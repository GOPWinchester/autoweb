import hashlib
import json
import secrets
from datetime import timedelta
from functools import wraps
from django.conf import settings
from django.http import JsonResponse
from django.utils import timezone
from .models import AuthToken


def hash_token(raw_token: str) -> str:
    return hashlib.sha256(raw_token.encode("utf-8")).hexdigest()


def issue_token(user, remember_me: bool = False) -> str:
    raw_token = secrets.token_urlsafe(32)
    ttl_days = (
        getattr(settings, "AUTH_TOKEN_REMEMBER_TTL_DAYS", 30)
        if remember_me
        else getattr(settings, "AUTH_TOKEN_TTL_DAYS", 7)
    )
    AuthToken.objects.create(
        user=user,
        token_hash=hash_token(raw_token),
        remember_me=remember_me,
        expires_at=timezone.now() + timedelta(days=ttl_days),
    )
    return raw_token


def extract_bearer_token(request) -> str:
    header = request.headers.get("Authorization", "")
    if header.startswith("Bearer "):
        return header[7:].strip()
    return ""


def authenticate_api_request(request):
    raw_token = extract_bearer_token(request)
    if raw_token:
        token_obj = (
            AuthToken.objects.select_related("user")
            .filter(token_hash=hash_token(raw_token))
            .first()
        )
        if token_obj and not token_obj.is_expired and token_obj.user.is_active:
            return token_obj.user
        return None
    if getattr(request, "user", None) and request.user.is_authenticated:
        return request.user
    return None


def revoke_request_token(request):
    raw_token = extract_bearer_token(request)
    if raw_token:
        AuthToken.objects.filter(token_hash=hash_token(raw_token)).delete()


def parse_json_body(request):
    if not request.body:
        return {}
    try:
        data = json.loads(request.body.decode("utf-8"))
        return data if isinstance(data, dict) else {}
    except (ValueError, UnicodeDecodeError):
        return None


def api_auth_required(view_func):
    @wraps(view_func)
    def wrapped(request, *args, **kwargs):
        user = authenticate_api_request(request)
        if not user:
            return JsonResponse(
                {"error": "ابتدا وارد حساب کاربری خود شوید."},
                status=401,
            )
        request.api_user = user
        return view_func(request, *args, **kwargs)

    return wrapped


def role_required(*allowed_roles):
    def decorator(view_func):
        @wraps(view_func)
        @api_auth_required
        def wrapped(request, *args, **kwargs):
            if request.api_user.role not in allowed_roles and not request.api_user.is_superuser:
                return JsonResponse(
                    {"error": "شما مجوز دسترسی به این بخش را ندارید."},
                    status=403,
                )
            return view_func(request, *args, **kwargs)

        return wrapped

    return decorator
