from decimal import Decimal, InvalidOperation
from django.contrib.auth import authenticate, get_user_model, logout
from django.db import IntegrityError
from django.http import JsonResponse
from django.urls import reverse_lazy
from django.views.decorators.csrf import csrf_exempt
from django.views.decorators.http import require_GET, require_http_methods, require_POST
from django.views.generic import CreateView

from .auth import (
    api_auth_required,
    issue_token,
    parse_json_body,
    revoke_request_token,
    role_required,
)
from .forms import RegistrationForm
from .models import CustomUser


class RegisterView(CreateView):
    """Original HTML registration view from sample-backend/views.py."""

    form_class = RegistrationForm
    template_name = "accounts/register.html"
    success_url = reverse_lazy("accounts:login")


def _normalize_digits(value: str) -> str:
    persian = "۰۱۲۳۴۵۶۷۸۹"
    arabic = "٠١٢٣٤٥٦٧٨٩"
    result = str(value or "").strip()
    for i, ch in enumerate(persian):
        result = result.replace(ch, str(i))
    for i, ch in enumerate(arabic):
        result = result.replace(ch, str(i))
    return result


@csrf_exempt
@require_POST
def api_login(request):
    payload = parse_json_body(request)
    if payload is None:
        return JsonResponse({"error": "ساختار درخواست نامعتبر است."}, status=400)

    username = str(payload.get("username", "")).strip()
    password = str(payload.get("password", ""))
    remember_me = bool(payload.get("rememberMe", False))

    if not username or not password:
        return JsonResponse(
            {"error": "نام کاربری و رمز عبور الزامی است."},
            status=400,
        )

    user = authenticate(request, username=username, password=password)
    if user is None:
        normalized = _normalize_digits(username)
        candidate = CustomUser.objects.filter(student_number=normalized).first()
        if candidate is not None:
            user = authenticate(request, username=candidate.username, password=password)

    if user is None or not user.is_active:
        return JsonResponse(
            {"error": "نام کاربری یا رمز عبور نادرست است."},
            status=401,
        )

    token = issue_token(user, remember_me=remember_me)
    return JsonResponse({"token": token, "user": user.to_profile_dict()})


@csrf_exempt
@require_POST
def api_register(request):
    payload = parse_json_body(request)
    if payload is None:
        return JsonResponse({"error": "ساختار درخواست نامعتبر است."}, status=400)

    username = str(payload.get("username", "")).strip()
    password = str(payload.get("password", ""))
    first_name = str(payload.get("firstName", "")).strip()
    last_name = str(payload.get("lastName", "")).strip()
    email = str(payload.get("email", "")).strip()
    student_number = _normalize_digits(payload.get("studentNumber", ""))

    if not username or len(username) < 3:
        return JsonResponse({"error": "نام کاربری باید حداقل ۳ کاراکتر باشد."}, status=400)
    if not password or len(password) < 6:
        return JsonResponse({"error": "رمز عبور باید حداقل ۶ کاراکتر باشد."}, status=400)
    if not first_name or not last_name:
        return JsonResponse({"error": "نام و نام خانوادگی الزامی است."}, status=400)
    if not student_number or not student_number.isdigit():
        return JsonResponse({"error": "شماره دانشجویی معتبر (فقط عدد) وارد کنید."}, status=400)

    User = get_user_model()
    if User.objects.filter(username=username).exists():
        return JsonResponse({"error": "این نام کاربری قبلاً ثبت شده است."}, status=409)
    if User.objects.filter(student_number=student_number).exists():
        return JsonResponse({"error": "این شماره دانشجویی قبلاً ثبت شده است."}, status=409)

    try:
        user = User.objects.create_user(
            username=username,
            password=password,
            first_name=first_name,
            last_name=last_name,
            email=email,
            role=CustomUser.Role.STUDENT,
            student_number=student_number,
            balance=Decimal("0"),
        )
    except IntegrityError:
        return JsonResponse({"error": "ثبت حساب کاربری با خطای تکراری مواجه شد."}, status=409)

    token = issue_token(user, remember_me=False)
    return JsonResponse({"token": token, "user": user.to_profile_dict()}, status=201)


@csrf_exempt
@require_POST
@api_auth_required
def api_logout(request):
    revoke_request_token(request)
    if request.user.is_authenticated:
        logout(request)
    return JsonResponse({"message": "خروج با موفقیت انجام شد."})


@require_GET
@api_auth_required
def api_me(request):
    return JsonResponse({"user": request.api_user.to_profile_dict()})


@csrf_exempt
@require_http_methods(["GET", "POST"])
@role_required(CustomUser.Role.MANAGER)
def api_users(request):
    User = get_user_model()
    if request.method == "GET":
        users = User.objects.order_by("id")
        return JsonResponse({"users": [u.to_profile_dict() for u in users]})

    payload = parse_json_body(request)
    if payload is None:
        return JsonResponse({"error": "ساختار درخواست نامعتبر است."}, status=400)

    username = str(payload.get("username", "")).strip()
    password = str(payload.get("password", ""))
    first_name = str(payload.get("firstName", "")).strip()
    last_name = str(payload.get("lastName", "")).strip()
    role = str(payload.get("role", CustomUser.Role.STUDENT)).strip()
    student_number = _normalize_digits(payload.get("studentNumber", "")) or None
    email = str(payload.get("email", "")).strip()

    if role not in CustomUser.Role.values:
        return JsonResponse({"error": "نقش کاربری نامعتبر است."}, status=400)
    if not username or len(password) < 6 or not first_name:
        return JsonResponse({"error": "نام کاربری، نام و رمز عبور (حداقل ۶ کاراکتر) الزامی است."}, status=400)

    try:
        balance = Decimal(str(payload.get("walletBalance", 0)))
        if balance < 0:
            raise InvalidOperation
    except (InvalidOperation, TypeError):
        return JsonResponse({"error": "مبلغ موجودی نامعتبر است."}, status=400)

    try:
        user = User.objects.create_user(
            username=username,
            password=password,
            first_name=first_name,
            last_name=last_name,
            email=email,
            role=role,
            student_number=student_number,
            balance=balance,
        )
    except IntegrityError:
        return JsonResponse({"error": "نام کاربری یا شماره دانشجویی تکراری است."}, status=409)

    return JsonResponse({"user": user.to_profile_dict()}, status=201)
