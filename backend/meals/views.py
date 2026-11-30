from datetime import date, datetime, time, timedelta
from decimal import Decimal, InvalidOperation
import uuid

from django.conf import settings
from django.contrib import messages
from django.contrib.auth import get_user_model
from django.contrib.auth.decorators import login_required
from django.db import IntegrityError, transaction
from django.db.models import Count, F, Q, Sum
from django.http import JsonResponse
from django.shortcuts import get_object_or_404, redirect, render
from django.urls import reverse
from django.utils import timezone
from django.views.decorators.csrf import csrf_exempt
from django.views.decorators.http import require_GET, require_http_methods, require_POST

from accounts.auth import api_auth_required, parse_json_body, role_required
from accounts.models import CustomUser

from .gateway import GatewayError, create_payment, verify_payment
from .models import (
    DiningHall,
    FoodItem,
    InventoryItem,
    MealDelegation,
    MealOption,
    PaymentOrder,
    Reservation,
    StockMovement,
    SupplyRequest,
    WalletEntry,
)


def _normalize_digits(value: str) -> str:
    persian = "۰۱۲۳۴۵۶۷۸۹"
    arabic = "٠١٢٣٤٥٦٧٨٩"
    result = str(value or "").strip()
    for i, ch in enumerate(persian):
        result = result.replace(ch, str(i))
    for i, ch in enumerate(arabic):
        result = result.replace(ch, str(i))
    return result


def _week_saturday(ref_date: date) -> date:
    days_since_saturday = (ref_date.weekday() + 2) % 7
    return ref_date - timedelta(days=days_since_saturday)


def _ensure_schedule_options(start_day: date, num_days: int = 13):
    """Ensure active dining halls, food items, and 2-week MealOptions exist."""
    halls = list(DiningHall.objects.filter(is_active=True))
    if not halls:
        central = DiningHall.objects.create(code="central", name="سلف مرکزی")
        dorm = DiningHall.objects.create(code="dorm", name="سلف خوابگاه")
        halls = [central, dorm]

    foods = list(FoodItem.objects.filter(is_active=True))
    if not foods:
        defaults = [
            ("omelet", "املت", "breakfast", 8500),
            ("bread-cheese", "نان، پنیر و گردو", "breakfast", 6500),
            ("lentils", "عدسی", "breakfast", 7500),
            ("chicken", "زرشک‌پلو با مرغ", "lunch", 18000),
            ("ghormeh", "چلوخورشت قورمه‌سبزی", "lunch", 16000),
            ("lentil-rice", "عدس‌پلو", "lunch", 13500),
            ("pasta", "ماکارونی", "dinner", 11500),
            ("kotlet", "کتلت و سیب‌زمینی", "dinner", 14000),
            ("kebab", "چلوکباب کوبیده", "dinner", 54000),
        ]
        for code, name, meal_type, price in defaults:
            foods.append(
                FoodItem.objects.create(
                    code=code,
                    name=name,
                    meal_type=meal_type,
                    default_price=Decimal(str(price)),
                )
            )

    default_stocks = {
        ("omelet", "central"): 12,
        ("omelet", "dorm"): 8,
        ("bread-cheese", "central"): 15,
        ("bread-cheese", "dorm"): 10,
        ("lentils", "central"): 8,
        ("lentils", "dorm"): 0,
        ("chicken", "central"): 12,
        ("chicken", "dorm"): 8,
        ("ghormeh", "central"): 0,
        ("ghormeh", "dorm"): 0,
        ("lentil-rice", "central"): 10,
        ("lentil-rice", "dorm"): 7,
        ("pasta", "central"): 14,
        ("pasta", "dorm"): 9,
        ("kotlet", "central"): 8,
        ("kotlet", "dorm"): 0,
        ("kebab", "central"): 8,
        ("kebab", "dorm"): 6,
    }

    tz = timezone.get_current_timezone()
    for offset in range(num_days):
        day = start_day + timedelta(days=offset)
        if day.weekday() == 4:  # Friday skipped in 6-day university week
            continue
        if MealOption.objects.filter(day=day).exists():
            continue
        deadline = timezone.make_aware(datetime.combine(day, time(23, 59)), tz)
        serving_end = timezone.make_aware(datetime.combine(day, time(21, 0)), tz)
        for food in foods:
            for hall in halls:
                stock = default_stocks.get((food.code, hall.code), 10)
                MealOption.objects.get_or_create(
                    day=day,
                    meal_type=food.meal_type,
                    variant=food.code,
                    dining_hall=hall,
                    defaults={
                        "title": food.name,
                        "food_item": food,
                        "price": food.default_price,
                        "no_show_penalty": Decimal("2000"),
                        "stock": stock,
                        "booking_deadline": deadline,
                        "serving_end": serving_end,
                        "is_active": True,
                    },
                )


# ---------------------------------------------------------------------------
# Classic Django Views (preserved from sample-backend/views (1).py)
# ---------------------------------------------------------------------------


@login_required
@require_GET
def menu(request):
    today = timezone.localdate()
    first = _week_saturday(today)
    options = MealOption.objects.filter(
        day__range=(first, first + timedelta(days=6)), is_active=True
    )
    reservations = Reservation.objects.filter(
        user=request.user,
        day__range=(first, first + timedelta(days=6)),
    ).exclude(status=Reservation.Status.CANCELLED).select_related("option")
    by_option = {}
    for item in options:
        by_option.setdefault((item.day, item.meal_type), []).append(item)
    by_res = {(r.day, r.meal_type): r for r in reservations}
    days = []
    for offset in range(7):
        day = first + timedelta(days=offset)
        groups = []
        for code, label in [("breakfast", "صبحانه"), ("lunch", "ناهار"), ("dinner", "شام")]:
            items = by_option.get((day, code), [])
            for item in items:
                item.open_for_booking = day >= today and timezone.now() < item.booking_deadline
            groups.append({"label": label, "items": items, "reservation": by_res.get((day, code))})
        days.append({"date": day, "groups": groups})
    return render(
        request,
        "meals/menu.html",
        {
            "days": days,
            "balance": request.user.balance,
            "wallet_entries": WalletEntry.objects.filter(user=request.user)[:10],
        },
    )


@login_required
@require_POST
def reserve(request, option_id):
    try:
        with transaction.atomic():
            user = get_user_model().objects.select_for_update().get(pk=request.user.pk)
            option = get_object_or_404(MealOption.objects.select_for_update(), pk=option_id, is_active=True)
            if option.day < timezone.localdate() or timezone.now() >= option.booking_deadline:
                messages.error(request, "مهلت رزرو این وعده تمام شده است.")
                return redirect("meals:menu")
            if Reservation.objects.filter(
                user=user, day=option.day, meal_type=option.meal_type
            ).exclude(status=Reservation.Status.CANCELLED).exists():
                messages.error(request, "برای این وعده قبلاً رزرو کرده‌اید.")
                return redirect("meals:menu")
            if option.stock <= 0:
                messages.error(request, "موجودی این غذا تمام شده است.")
                return redirect("meals:menu")
            cost = Decimal(option.price)
            if user.balance < cost:
                messages.error(request, "موجودی کیف پول کافی نیست.")
                return redirect("meals:menu")
            r = Reservation.objects.create(
                user=user,
                option=option,
                dining_hall=option.dining_hall,
                day=option.day,
                meal_type=option.meal_type,
                price_paid=cost,
                penalty_amount=option.no_show_penalty,
            )
            option.stock -= 1
            option.save(update_fields=["stock"])
            user.balance -= cost
            user.save(update_fields=["balance"])
            WalletEntry.objects.create(
                user=user,
                kind=WalletEntry.Kind.RESERVATION,
                amount=-cost,
                balance_after=user.balance,
                key=f"reservation:{r.pk}",
            )
    except IntegrityError:
        messages.error(request, "برای این وعده قبلاً رزرو ثبت شده است.")
        return redirect("meals:menu")
    messages.success(request, "رزرو انجام شد.")
    return redirect("meals:menu")


@login_required
@require_POST
def start_topup(request):
    try:
        amount = Decimal(request.POST.get("amount", ""))
    except (InvalidOperation, TypeError):
        messages.error(request, "مبلغ نامعتبر است.")
        return redirect("meals:menu")
    if amount != amount.to_integral_value() or not 10000 <= amount <= 100000000:
        messages.error(request, "مبلغ باید عدد صحیحی بین ۱۰٬۰۰۰ و ۱۰۰٬۰۰۰٬۰۰۰ تومان باشد.")
        return redirect("meals:menu")
    if not settings.ZARINPAL_MERCHANT_ID:
        messages.error(request, "درگاه پیکربندی نشده است.")
        return redirect("meals:menu")
    order = PaymentOrder.objects.create(
        user=request.user, amount=amount, sandbox=settings.ZARINPAL_SANDBOX
    )
    try:
        authority, url = create_payment(
            amount,
            request.build_absolute_uri(reverse("meals:payment_callback")),
            order.sandbox,
        )
    except GatewayError:
        messages.error(request, "شروع پرداخت ممکن نشد.")
        return redirect("meals:menu")
    order.authority = authority
    order.status = PaymentOrder.Status.PENDING
    order.save(update_fields=["authority", "status"])
    return redirect(url)


@require_GET
def payment_callback(request):
    order = PaymentOrder.objects.filter(authority=request.GET.get("Authority", "")).first()
    if not order:
        return render(request, "meals/payment_result.html", {"message": "سفارش پرداخت پیدا نشد."})
    if order.status == PaymentOrder.Status.PAID:
        return render(request, "meals/payment_result.html", {"message": "پرداخت قبلاً ثبت شده است."})
    if request.GET.get("Status") != "OK":
        PaymentOrder.objects.filter(pk=order.pk, status=PaymentOrder.Status.PENDING).update(
            status=PaymentOrder.Status.FAILED
        )
        return render(request, "meals/payment_result.html", {"message": "پرداخت تأیید نشد."})
    try:
        result = verify_payment(order.authority, order.amount, order.sandbox)
    except GatewayError:
        return render(
            request,
            "meals/payment_result.html",
            {"message": "تأیید پرداخت فعلاً ممکن نیست؛ بعداً پیگیری کنید."},
        )
    if result.get("code") not in (100, 101) or not result.get("ref_id"):
        return render(
            request,
            "meals/payment_result.html",
            {"message": "پرداخت تأیید نشد؛ کیف پول تغییر نکرد."},
        )
    with transaction.atomic():
        locked = PaymentOrder.objects.select_for_update().get(pk=order.pk)
        if locked.status != PaymentOrder.Status.PAID:
            user = get_user_model().objects.select_for_update().get(pk=locked.user_id)
            key = f"topup:{locked.pk}"
            if not WalletEntry.objects.filter(key=key).exists():
                user.balance += Decimal(locked.amount)
                user.save(update_fields=["balance"])
                WalletEntry.objects.create(
                    user=user,
                    kind=WalletEntry.Kind.TOPUP,
                    amount=locked.amount,
                    balance_after=user.balance,
                    key=key,
                )
            locked.status = PaymentOrder.Status.PAID
            locked.ref_id = str(result["ref_id"])
            locked.save(update_fields=["status", "ref_id"])
    return render(request, "meals/payment_result.html", {"message": "پرداخت تأیید و کیف پول شارژ شد."})


# ---------------------------------------------------------------------------
# Student JSON REST APIs
# ---------------------------------------------------------------------------


@require_GET
@api_auth_required
def api_schedule(request):
    today = timezone.localdate()
    start_day = _week_saturday(today)
    end_day = start_day + timedelta(days=12)
    _ensure_schedule_options(start_day, num_days=13)

    halls = [
        {"id": hall.code, "name": hall.name}
        for hall in DiningHall.objects.filter(is_active=True)
    ]

    options = (
        MealOption.objects.filter(day__range=(start_day, end_day), is_active=True)
        .select_related("dining_hall")
        .order_by("day", "meal_type", "id")
    )

    by_day = {}
    meal_meta = [
        ("breakfast", "صبحانه"),
        ("lunch", "ناهار"),
        ("dinner", "شام"),
    ]

    for opt in options:
        day_key = opt.day.isoformat()
        day_bucket = by_day.setdefault(day_key, {m: {} for m, _ in meal_meta})
        foods_map = day_bucket[opt.meal_type]
        food_entry = foods_map.setdefault(
            opt.variant,
            {
                "id": opt.variant,
                "name": opt.title,
                "price": int(opt.price),
                "stock": {},
                "optionIds": {},
            },
        )
        hall_code = opt.dining_hall.code if opt.dining_hall else "central"
        food_entry["stock"][hall_code] = opt.stock
        food_entry["optionIds"][hall_code] = opt.pk

    schedule_by_day = {}
    for day_key, meals_dict in by_day.items():
        schedule_by_day[day_key] = [
            {
                "id": meal_id,
                "title": meal_title,
                "foods": list(meals_dict[meal_id].values()),
            }
            for meal_id, meal_title in meal_meta
        ]

    active_reservations = {}
    history = []
    for res in Reservation.objects.filter(user=request.api_user).select_related(
        "option", "dining_hall", "option__dining_hall"
    ):
        res_dict = res.to_dict()
        history.append(res_dict)
        if res.status != Reservation.Status.CANCELLED:
            active_reservations[res_dict["key"]] = res_dict

    return JsonResponse(
        {
            "walletBalance": int(request.api_user.balance),
            "diningHalls": halls,
            "scheduleByDay": schedule_by_day,
            "reservations": active_reservations,
            "history": history,
        }
    )


@csrf_exempt
@require_POST
@api_auth_required
def api_create_reservation(request):
    payload = parse_json_body(request)
    if payload is None:
        return JsonResponse({"error": "ساختار درخواست نامعتبر است."}, status=400)

    meal_date_str = str(payload.get("mealDate", "")).strip()
    meal_type = str(payload.get("mealType", "")).strip()
    food_id = str(payload.get("foodId", "")).strip()
    hall_id = str(payload.get("hallId", "")).strip()

    try:
        meal_date = date.fromisoformat(meal_date_str)
    except ValueError:
        return JsonResponse({"error": "تاریخ وعده نامعتبر است."}, status=400)

    if meal_type not in MealOption.MealType.values:
        return JsonResponse({"error": "نوع وعده غذایی نامعتبر است."}, status=400)

    try:
        with transaction.atomic():
            user = get_user_model().objects.select_for_update().get(pk=request.api_user.pk)
            hall = DiningHall.objects.filter(code=hall_id, is_active=True).first()
            if not hall:
                return JsonResponse({"error": "سلف انتخاب‌شده معتبر نیست."}, status=400)

            option = (
                MealOption.objects.select_for_update()
                .filter(
                    day=meal_date,
                    meal_type=meal_type,
                    variant=food_id,
                    dining_hall=hall,
                    is_active=True,
                )
                .first()
            )
            if not option:
                return JsonResponse({"error": "گزینه غذایی انتخاب‌شده در این روز موجود نیست."}, status=404)

            if Reservation.objects.filter(
                user=user, day=meal_date, meal_type=meal_type
            ).exclude(status=Reservation.Status.CANCELLED).exists():
                return JsonResponse({"error": "برای این وعده قبلاً رزرو ثبت شده است."}, status=409)

            if option.stock <= 0:
                return JsonResponse(
                    {"error": "موجودی این غذا در سلف انتخاب‌شده تمام شده است."},
                    status=400,
                )

            cost = Decimal(option.price)
            if user.balance < cost:
                deficit = int(cost - user.balance)
                return JsonResponse(
                    {"error": f"موجودی کیف پول کافی نیست. کسری موجودی {deficit:,} تومان است."},
                    status=400,
                )

            res = Reservation.objects.create(
                user=user,
                option=option,
                dining_hall=hall,
                day=meal_date,
                meal_type=meal_type,
                price_paid=cost,
                penalty_amount=option.no_show_penalty,
            )
            option.stock -= 1
            option.save(update_fields=["stock"])

            user.balance -= cost
            user.save(update_fields=["balance"])

            WalletEntry.objects.create(
                user=user,
                kind=WalletEntry.Kind.RESERVATION,
                amount=-cost,
                balance_after=user.balance,
                key=f"reservation:{res.pk}",
            )
    except IntegrityError:
        return JsonResponse({"error": "برای این وعده قبلاً رزرو ثبت شده است."}, status=409)

    meal_title = dict(MealOption.MealType.choices).get(meal_type, meal_type)
    return JsonResponse(
        {
            "reservation": res.to_dict(),
            "walletBalance": int(user.balance),
            "remainingStock": option.stock,
            "message": f"رزرو {meal_title} ثبت شد.",
        },
        status=201,
    )


@csrf_exempt
@require_POST
@api_auth_required
def api_cancel_reservation(request, code):
    with transaction.atomic():
        user = get_user_model().objects.select_for_update().get(pk=request.api_user.pk)
        res = (
            Reservation.objects.select_for_update()
            .select_related("option", "dining_hall")
            .filter(code=code, user=user)
            .first()
        )
        if not res:
            return JsonResponse({"error": "رزرو موردنظر یافت نشد."}, status=404)
        if res.status == Reservation.Status.CANCELLED:
            return JsonResponse({"error": "این رزرو قبلاً لغو شده است."}, status=400)

        res.status = Reservation.Status.CANCELLED
        res.save(update_fields=["status"])

        option = MealOption.objects.select_for_update().get(pk=res.option_id)
        option.stock += 1
        option.save(update_fields=["stock"])

        refund = Decimal(res.price_paid)
        user.balance += refund
        user.save(update_fields=["balance"])

        WalletEntry.objects.create(
            user=user,
            kind=WalletEntry.Kind.REFUND,
            amount=refund,
            balance_after=user.balance,
            key=f"refund:{res.pk}",
        )

    return JsonResponse(
        {
            "reservation": res.to_dict(),
            "walletBalance": int(user.balance),
            "remainingStock": option.stock,
            "message": f"رزرو لغو شد و {int(refund):,} تومان به کیف پول برگشت.",
        }
    )


@require_GET
@api_auth_required
def api_reservation_history(request):
    history = [
        res.to_dict()
        for res in Reservation.objects.filter(user=request.api_user).select_related(
            "option", "dining_hall", "option__dining_hall"
        )
    ]
    return JsonResponse({"history": history})


@require_GET
@api_auth_required
def api_wallet(request):
    entries = [
        entry.to_dict()
        for entry in WalletEntry.objects.filter(user=request.api_user)[:30]
    ]
    return JsonResponse(
        {
            "walletBalance": int(request.api_user.balance),
            "entries": entries,
            "gatewayConfigured": bool(settings.ZARINPAL_MERCHANT_ID),
            "sandbox": bool(settings.ZARINPAL_SANDBOX),
        }
    )


@csrf_exempt
@require_POST
@api_auth_required
def api_wallet_topup(request):
    payload = parse_json_body(request)
    if payload is None:
        return JsonResponse({"error": "ساختار درخواست نامعتبر است."}, status=400)

    raw_amount = _normalize_digits(str(payload.get("amount", "")))
    try:
        amount = Decimal(raw_amount)
    except (InvalidOperation, TypeError):
        return JsonResponse({"error": "مبلغ نامعتبر است."}, status=400)

    if amount != amount.to_integral_value() or not 10000 <= amount <= 100000000:
        return JsonResponse(
            {"error": "مبلغ باید عدد صحیحی بین ۱۰٬۰۰۰ و ۱۰۰٬۰۰۰٬۰۰۰ تومان باشد."},
            status=400,
        )

    if settings.ZARINPAL_MERCHANT_ID:
        order = PaymentOrder.objects.create(
            user=request.api_user,
            amount=amount,
            sandbox=settings.ZARINPAL_SANDBOX,
        )
        try:
            authority, payment_url = create_payment(
                amount,
                request.build_absolute_uri(reverse("meals:payment_callback")),
                order.sandbox,
            )
        except GatewayError:
            return JsonResponse({"error": "اتصال به درگاه پرداخت زرین‌پال ممکن نشد."}, status=502)
        order.authority = authority
        order.status = PaymentOrder.Status.PENDING
        order.save(update_fields=["authority", "status"])
        return JsonResponse(
            {
                "mode": "gateway",
                "paymentUrl": payment_url,
                "authority": authority,
                "message": "در حال انتقال به درگاه پرداخت...",
            }
        )

    if not settings.ZARINPAL_SANDBOX:
        return JsonResponse({"error": "درگاه پرداخت پیکربندی نشده است."}, status=503)

    # Sandbox direct top-up simulation when ZARINPAL_MERCHANT_ID is empty in dev mode
    with transaction.atomic():
        user = get_user_model().objects.select_for_update().get(pk=request.api_user.pk)
        ref_id = f"SBX-{uuid.uuid4().hex[:8].upper()}"
        order = PaymentOrder.objects.create(
            user=user,
            amount=amount,
            authority=f"A-{uuid.uuid4().hex[:16]}",
            ref_id=ref_id,
            status=PaymentOrder.Status.PAID,
            sandbox=True,
        )
        user.balance += amount
        user.save(update_fields=["balance"])
        entry = WalletEntry.objects.create(
            user=user,
            kind=WalletEntry.Kind.TOPUP,
            amount=amount,
            balance_after=user.balance,
            key=f"topup:{order.pk}",
        )

    return JsonResponse(
        {
            "mode": "sandbox",
            "walletBalance": int(user.balance),
            "refId": ref_id,
            "entry": entry.to_dict(),
            "message": "کیف پول در حالت آزمایشی با موفقیت شارژ شد.",
        },
        status=201,
    )


@csrf_exempt
@require_http_methods(["GET", "POST"])
@api_auth_required
def api_delegations(request):
    user = request.api_user
    owner_number = _normalize_digits(user.student_number or "")

    if request.method == "GET":
        qs = MealDelegation.objects.select_related("owner").filter(
            Q(owner=user) | Q(representative=user) | (Q(representative_number=owner_number) if owner_number else Q(pk__isnull=True))
        )
        items = [item.to_dict() for item in qs]
        return JsonResponse({"requests": items})

    payload = parse_json_body(request)
    if payload is None:
        return JsonResponse({"error": "ساختار درخواست نامعتبر است."}, status=400)

    date_str = str(payload.get("date", "")).strip()
    meal = str(payload.get("meal", "")).strip()
    rep_number = _normalize_digits(payload.get("representativeNumber", ""))

    if not owner_number:
        return JsonResponse({"error": "شماره دانشجویی در حساب کاربری شما ثبت نشده است."}, status=400)

    try:
        delegation_date = date.fromisoformat(date_str)
    except ValueError:
        return JsonResponse({"error": "تاریخ معتبر نیست."}, status=400)

    if meal not in ("صبحانه", "ناهار", "شام"):
        return JsonResponse({"error": "وعده غذایی معتبر نیست."}, status=400)

    if not rep_number or not rep_number.isdigit():
        return JsonResponse({"error": "شماره دانشجویی نماینده باید فقط شامل عدد باشد."}, status=400)

    if rep_number == owner_number:
        return JsonResponse(
            {"error": "شمارهٔ نماینده باید با شمارهٔ دانشجویی شما متفاوت باشد."},
            status=400,
        )

    already_exists = MealDelegation.objects.filter(
        owner=user,
        date=delegation_date,
        meal=meal,
        status__in=[MealDelegation.Status.PENDING, MealDelegation.Status.APPROVED],
    ).exists()
    if already_exists:
        return JsonResponse({"error": "برای این وعده یک درخواست فعال وجود دارد."}, status=409)

    rep_user = CustomUser.objects.filter(student_number=rep_number).first()
    delegation = MealDelegation.objects.create(
        owner=user,
        representative=rep_user,
        representative_number=rep_number,
        date=delegation_date,
        meal=meal,
        status=MealDelegation.Status.PENDING,
    )
    return JsonResponse({"request": delegation.to_dict()}, status=201)


@csrf_exempt
@require_http_methods(["PATCH", "POST"])
@api_auth_required
def api_delegation_update(request, delegation_id):
    payload = parse_json_body(request)
    if payload is None:
        return JsonResponse({"error": "ساختار درخواست نامعتبر است."}, status=400)

    next_status = str(payload.get("status", "")).strip()
    user = request.api_user
    owner_number = _normalize_digits(user.student_number or "")

    with transaction.atomic():
        item = MealDelegation.objects.select_for_update().filter(pk=delegation_id).first()
        if not item:
            return JsonResponse({"error": "درخواست نمایندگی یافت نشد."}, status=404)

        owner_can_cancel = (
            next_status == MealDelegation.Status.CANCELLED
            and item.owner_id == user.pk
            and item.status in (MealDelegation.Status.PENDING, MealDelegation.Status.APPROVED)
        )
        rep_can_respond = (
            next_status in (MealDelegation.Status.APPROVED, MealDelegation.Status.DECLINED)
            and (item.representative_id == user.pk or (owner_number and item.representative_number == owner_number))
            and item.status == MealDelegation.Status.PENDING
        )

        if not owner_can_cancel and not rep_can_respond:
            return JsonResponse(
                {"error": "وضعیت درخواست تغییر کرده یا شما مجاز به این عملیات نیستید."},
                status=403,
            )

        item.status = next_status
        if rep_can_respond and item.representative_id is None:
            item.representative = user
        item.save(update_fields=["status", "representative", "updated_at"])

    return JsonResponse({"request": item.to_dict()})


# ---------------------------------------------------------------------------
# Manager JSON REST APIs (RoleDashboard: manager)
# ---------------------------------------------------------------------------


@require_GET
@role_required(CustomUser.Role.MANAGER)
def api_manager_overview(request):
    total_users = CustomUser.objects.count()
    total_students = CustomUser.objects.filter(role=CustomUser.Role.STUDENT).count()
    active_reservations = Reservation.objects.exclude(status=Reservation.Status.CANCELLED)
    revenue = active_reservations.aggregate(total=Sum("price_paid"))["total"] or 0
    by_meal = list(
        active_reservations.values("meal_type").annotate(count=Count("id")).order_by("meal_type")
    )
    low_stock_items = InventoryItem.objects.filter(quantity__lte=F("min_threshold")).count()
    return JsonResponse(
        {
            "stats": {
                "totalUsers": total_users,
                "totalStudents": total_students,
                "activeReservations": active_reservations.count(),
                "totalRevenue": int(revenue),
                "lowStockItems": low_stock_items,
                "pendingSupplyRequests": SupplyRequest.objects.filter(
                    status=SupplyRequest.Status.PENDING
                ).count(),
            },
            "reservationsByMeal": by_meal,
        }
    )


@csrf_exempt
@require_http_methods(["GET", "POST"])
@role_required(CustomUser.Role.MANAGER)
def api_manager_foods(request):
    if request.method == "GET":
        foods = [
            {
                "id": f.pk,
                "code": f.code,
                "name": f.name,
                "mealType": f.meal_type,
                "mealTitle": f.get_meal_type_display(),
                "price": int(f.default_price),
                "isActive": f.is_active,
            }
            for f in FoodItem.objects.all()
        ]
        return JsonResponse({"foods": foods})

    payload = parse_json_body(request)
    if payload is None:
        return JsonResponse({"error": "ساختار درخواست نامعتبر است."}, status=400)

    name = str(payload.get("name", "")).strip()
    meal_type = str(payload.get("mealType", "")).strip()
    raw_price = _normalize_digits(str(payload.get("price", "")))
    if not name or meal_type not in FoodItem.MealType.values:
        return JsonResponse({"error": "نام غذا و وعده غذایی معتبر الزامی است."}, status=400)
    try:
        price = Decimal(raw_price)
        if price < 0 or price != price.to_integral_value():
            raise InvalidOperation
    except (InvalidOperation, TypeError):
        return JsonResponse({"error": "قیمت معتبر وارد کنید."}, status=400)

    code = f"food-{uuid.uuid4().hex[:8]}"
    food = FoodItem.objects.create(
        code=code,
        name=name,
        meal_type=meal_type,
        default_price=price,
        is_active=True,
    )
    return JsonResponse(
        {
            "food": {
                "id": food.pk,
                "code": food.code,
                "name": food.name,
                "mealType": food.meal_type,
                "mealTitle": food.get_meal_type_display(),
                "price": int(food.default_price),
                "isActive": food.is_active,
            }
        },
        status=201,
    )


@csrf_exempt
@require_http_methods(["GET", "POST"])
@role_required(CustomUser.Role.MANAGER)
def api_manager_program(request):
    today = timezone.localdate()
    start_day = _week_saturday(today)
    _ensure_schedule_options(start_day, num_days=13)

    if request.method == "GET":
        options = (
            MealOption.objects.filter(day__gte=start_day)
            .select_related("dining_hall")
            .order_by("day", "meal_type", "id")[:80]
        )
        return JsonResponse(
            {
                "program": [
                    {
                        "id": o.pk,
                        "day": o.day.isoformat(),
                        "mealType": o.meal_type,
                        "mealTitle": o.get_meal_type_display(),
                        "title": o.title,
                        "hallName": o.dining_hall.name if o.dining_hall else "سلف مرکزی",
                        "price": int(o.price),
                        "stock": o.stock,
                    }
                    for o in options
                ],
                "diningHalls": [
                    {"id": h.code, "name": h.name} for h in DiningHall.objects.filter(is_active=True)
                ],
            }
        )

    payload = parse_json_body(request)
    if payload is None:
        return JsonResponse({"error": "ساختار درخواست نامعتبر است."}, status=400)

    try:
        day = date.fromisoformat(str(payload.get("day", "")).strip())
        stock = int(_normalize_digits(str(payload.get("stock", "10"))))
        price = Decimal(_normalize_digits(str(payload.get("price", "0"))))
    except (ValueError, InvalidOperation):
        return JsonResponse({"error": "تاریخ، قیمت یا موجودی نامعتبر است."}, status=400)

    meal_type = str(payload.get("mealType", "")).strip()
    title = str(payload.get("title", "")).strip()
    hall_code = str(payload.get("hallId", "central")).strip()
    hall = DiningHall.objects.filter(code=hall_code, is_active=True).first()

    if not title or meal_type not in MealOption.MealType.values or not hall or stock < 0 or price < 0:
        return JsonResponse({"error": "اطلاعات برنامه غذایی کامل نیست."}, status=400)

    tz = timezone.get_current_timezone()
    option, _ = MealOption.objects.update_or_create(
        day=day,
        meal_type=meal_type,
        variant=f"custom-{uuid.uuid4().hex[:6]}",
        dining_hall=hall,
        defaults={
            "title": title,
            "price": price,
            "stock": stock,
            "booking_deadline": timezone.make_aware(datetime.combine(day, time(23, 59)), tz),
            "serving_end": timezone.make_aware(datetime.combine(day, time(21, 0)), tz),
            "is_active": True,
        },
    )
    return JsonResponse(
        {
            "option": {
                "id": option.pk,
                "day": option.day.isoformat(),
                "mealType": option.meal_type,
                "mealTitle": option.get_meal_type_display(),
                "title": option.title,
                "hallName": hall.name,
                "price": int(option.price),
                "stock": option.stock,
            }
        },
        status=201,
    )


@require_GET
@role_required(CustomUser.Role.MANAGER)
def api_manager_orders(request):
    orders = [
        res.to_dict()
        for res in Reservation.objects.select_related(
            "user", "option", "dining_hall", "option__dining_hall"
        )[:100]
    ]
    return JsonResponse({"orders": orders})


# ---------------------------------------------------------------------------
# Warehouse JSON REST APIs (RoleDashboard: warehouse & manager)
# ---------------------------------------------------------------------------


@require_GET
@role_required(CustomUser.Role.WAREHOUSE, CustomUser.Role.MANAGER)
def api_warehouse_overview(request):
    items = [item.to_dict() for item in InventoryItem.objects.all()]
    movements = [m.to_dict() for m in StockMovement.objects.select_related("item", "created_by")[:30]]
    supply_requests = [
        s.to_dict() for s in SupplyRequest.objects.select_related("item", "requested_by")[:30]
    ]
    return JsonResponse(
        {
            "summary": {
                "totalItems": len(items),
                "lowStockCount": sum(1 for i in items if i["lowStock"]),
                "recentMovements": len(movements),
                "pendingSupplyRequests": sum(1 for s in supply_requests if s["status"] == "pending"),
            },
            "items": items,
            "movements": movements,
            "supplyRequests": supply_requests,
        }
    )


@csrf_exempt
@require_http_methods(["GET", "POST"])
@role_required(CustomUser.Role.WAREHOUSE, CustomUser.Role.MANAGER)
def api_warehouse_goods(request):
    if request.method == "GET":
        return JsonResponse({"items": [item.to_dict() for item in InventoryItem.objects.all()]})

    payload = parse_json_body(request)
    if payload is None:
        return JsonResponse({"error": "ساختار درخواست نامعتبر است."}, status=400)

    name = str(payload.get("name", "")).strip()
    unit = str(payload.get("unit", "کیلوگرم")).strip() or "کیلوگرم"
    try:
        quantity = Decimal(_normalize_digits(str(payload.get("quantity", "0"))))
        min_threshold = Decimal(_normalize_digits(str(payload.get("minThreshold", "10"))))
        if quantity < 0 or min_threshold < 0:
            raise InvalidOperation
    except (InvalidOperation, TypeError):
        return JsonResponse({"error": "مقدار موجودی یا حداقل آستانه نامعتبر است."}, status=400)

    if not name:
        return JsonResponse({"error": "نام کالا الزامی است."}, status=400)

    try:
        item = InventoryItem.objects.create(
            name=name, unit=unit, quantity=quantity, min_threshold=min_threshold
        )
    except IntegrityError:
        return JsonResponse({"error": "کالایی با این نام قبلاً ثبت شده است."}, status=409)

    return JsonResponse({"item": item.to_dict()}, status=201)


@csrf_exempt
@require_POST
@role_required(CustomUser.Role.WAREHOUSE, CustomUser.Role.MANAGER)
def api_warehouse_movement(request):
    payload = parse_json_body(request)
    if payload is None:
        return JsonResponse({"error": "ساختار درخواست نامعتبر است."}, status=400)

    item_id = payload.get("itemId")
    movement_type = str(payload.get("movementType", "")).strip()
    note = str(payload.get("note", "")).strip()
    try:
        quantity = Decimal(_normalize_digits(str(payload.get("quantity", "0"))))
        if quantity <= 0:
            raise InvalidOperation
    except (InvalidOperation, TypeError):
        return JsonResponse({"error": "مقدار باید بزرگ‌تر از صفر باشد."}, status=400)

    if movement_type not in StockMovement.MovementType.values:
        return JsonResponse({"error": "نوع تراکنش انبار نامعتبر است."}, status=400)

    with transaction.atomic():
        item = InventoryItem.objects.select_for_update().filter(pk=item_id).first()
        if not item:
            return JsonResponse({"error": "کالای انتخاب‌شده یافت نشد."}, status=404)
        if movement_type == StockMovement.MovementType.OUTBOUND and item.quantity < quantity:
            return JsonResponse({"error": "موجودی انبار برای خروج کافی نیست."}, status=400)

        if movement_type == StockMovement.MovementType.INBOUND:
            item.quantity += quantity
        else:
            item.quantity -= quantity
        item.save(update_fields=["quantity", "updated_at"])

        movement = StockMovement.objects.create(
            item=item,
            movement_type=movement_type,
            quantity=quantity,
            note=note,
            created_by=request.api_user,
        )

    return JsonResponse({"movement": movement.to_dict(), "item": item.to_dict()}, status=201)


@csrf_exempt
@require_http_methods(["GET", "POST"])
@role_required(CustomUser.Role.WAREHOUSE, CustomUser.Role.MANAGER)
def api_warehouse_supply_requests(request):
    if request.method == "GET":
        return JsonResponse(
            {
                "supplyRequests": [
                    s.to_dict()
                    for s in SupplyRequest.objects.select_related("item", "requested_by")[:50]
                ]
            }
        )

    payload = parse_json_body(request)
    if payload is None:
        return JsonResponse({"error": "ساختار درخواست نامعتبر است."}, status=400)

    item_id = payload.get("itemId")
    note = str(payload.get("note", "")).strip()
    try:
        quantity = Decimal(_normalize_digits(str(payload.get("quantity", "0"))))
        if quantity <= 0:
            raise InvalidOperation
    except (InvalidOperation, TypeError):
        return JsonResponse({"error": "مقدار درخواست باید بزرگ‌تر از صفر باشد."}, status=400)

    item = InventoryItem.objects.filter(pk=item_id).first()
    if not item:
        return JsonResponse({"error": "کالای انتخاب‌شده یافت نشد."}, status=404)

    supply_req = SupplyRequest.objects.create(
        item=item,
        quantity=quantity,
        note=note,
        requested_by=request.api_user,
    )
    return JsonResponse({"supplyRequest": supply_req.to_dict()}, status=201)
