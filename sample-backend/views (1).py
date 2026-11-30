from datetime import timedelta
from decimal import Decimal,InvalidOperation
from django.conf import settings
from django.contrib import messages
from django.contrib.auth import get_user_model
from django.contrib.auth.decorators import login_required
from django.db import IntegrityError,transaction
from django.shortcuts import get_object_or_404,redirect,render
from django.urls import reverse
from django.utils import timezone
from django.views.decorators.http import require_GET,require_POST
from .gateway import GatewayError,create_payment,verify_payment
from .models import MealOption,PaymentOrder,Reservation,WalletEntry
@login_required
@require_GET
def menu(request):
    today=timezone.localdate(); first=today-timedelta(days=(today.weekday()+2)%7)
    options=MealOption.objects.filter(day__range=(first,first+timedelta(days=6)),is_active=True)
    reservations=Reservation.objects.filter(user=request.user,day__range=(first,first+timedelta(days=6))).select_related("option")
    by_option={}
    for item in options: by_option.setdefault((item.day,item.meal_type),[]).append(item)
    by_res={(r.day,r.meal_type):r for r in reservations}; days=[]
    for offset in range(7):
        day=first+timedelta(days=offset); groups=[]
        for code,label in [("breakfast","صبحانه"),("lunch","ناهار"),("dinner","شام")]:
            items=by_option.get((day,code),[])
            for item in items: item.open_for_booking=day>=today and timezone.now()<item.booking_deadline
            groups.append({"label":label,"items":items,"reservation":by_res.get((day,code))})
        days.append({"date":day,"groups":groups})
    return render(request,"meals/menu.html",{"days":days,"balance":request.user.balance,"wallet_entries":WalletEntry.objects.filter(user=request.user)[:10]})
@login_required
@require_POST
def reserve(request,option_id):
    try:
        with transaction.atomic():
            user=get_user_model().objects.select_for_update().get(pk=request.user.pk)
            option=get_object_or_404(MealOption,pk=option_id,is_active=True)
            if option.day<timezone.localdate() or timezone.now()>=option.booking_deadline:
                messages.error(request,"مهلت رزرو این وعده تمام شده است."); return redirect("meals:menu")
            if Reservation.objects.filter(user=user,day=option.day,meal_type=option.meal_type).exists():
                messages.error(request,"برای این وعده قبلاً رزرو کرده‌اید."); return redirect("meals:menu")
            cost=Decimal(option.price)
            if user.balance<cost: messages.error(request,"موجودی کیف پول کافی نیست."); return redirect("meals:menu")
            r=Reservation.objects.create(user=user,option=option,day=option.day,meal_type=option.meal_type,price_paid=cost,penalty_amount=option.no_show_penalty)
            user.balance-=cost; user.save(update_fields=["balance"])
            WalletEntry.objects.create(user=user,kind=WalletEntry.Kind.RESERVATION,amount=-cost,balance_after=user.balance,key=f"reservation:{r.pk}")
    except IntegrityError:
        messages.error(request,"برای این وعده قبلاً رزرو ثبت شده است."); return redirect("meals:menu")
    messages.success(request,"رزرو انجام شد."); return redirect("meals:menu")
@login_required
@require_POST
def start_topup(request):
    try: amount=Decimal(request.POST.get("amount",""))
    except (InvalidOperation,TypeError): messages.error(request,"مبلغ نامعتبر است."); return redirect("meals:menu")
    if amount!=amount.to_integral_value() or not 10000<=amount<=100000000:
        messages.error(request,"مبلغ باید عدد صحیحی بین ۱۰٬۰۰۰ و ۱۰۰٬۰۰۰٬۰۰۰ ریال باشد."); return redirect("meals:menu")
    if not settings.ZARINPAL_MERCHANT_ID: messages.error(request,"درگاه پیکربندی نشده است."); return redirect("meals:menu")
    order=PaymentOrder.objects.create(user=request.user,amount=amount,sandbox=settings.ZARINPAL_SANDBOX)
    try: authority,url=create_payment(amount,request.build_absolute_uri(reverse("meals:payment_callback")),order.sandbox)
    except GatewayError: messages.error(request,"شروع پرداخت ممکن نشد."); return redirect("meals:menu")
    order.authority=authority; order.status=PaymentOrder.Status.PENDING; order.save(update_fields=["authority","status"]); return redirect(url)
@require_GET
def payment_callback(request):
    order=PaymentOrder.objects.filter(authority=request.GET.get("Authority","" )).first()
    if not order: return render(request,"meals/payment_result.html",{"message":"سفارش پرداخت پیدا نشد."})
    if order.status==PaymentOrder.Status.PAID: return render(request,"meals/payment_result.html",{"message":"پرداخت قبلاً ثبت شده است."})
    if request.GET.get("Status")!="OK":
        PaymentOrder.objects.filter(pk=order.pk,status=PaymentOrder.Status.PENDING).update(status=PaymentOrder.Status.FAILED)
        return render(request,"meals/payment_result.html",{"message":"پرداخت تأیید نشد."})
    try: result=verify_payment(order.authority,order.amount,order.sandbox)
    except GatewayError: return render(request,"meals/payment_result.html",{"message":"تأیید پرداخت فعلاً ممکن نیست؛ بعداً پیگیری کنید."})
    if result.get("code") not in (100,101) or not result.get("ref_id"): return render(request,"meals/payment_result.html",{"message":"پرداخت تأیید نشد؛ کیف پول تغییر نکرد."})
    with transaction.atomic():
        locked=PaymentOrder.objects.select_for_update().get(pk=order.pk)
        if locked.status!=PaymentOrder.Status.PAID:
            user=get_user_model().objects.select_for_update().get(pk=locked.user_id); key=f"topup:{locked.pk}"
            if not WalletEntry.objects.filter(key=key).exists():
                user.balance+=Decimal(locked.amount); user.save(update_fields=["balance"])
                WalletEntry.objects.create(user=user,kind=WalletEntry.Kind.TOPUP,amount=locked.amount,balance_after=user.balance,key=key)
            locked.status=PaymentOrder.Status.PAID; locked.ref_id=str(result["ref_id"]); locked.save(update_fields=["status","ref_id"])
    return render(request,"meals/payment_result.html",{"message":"پرداخت تأیید و کیف پول شارژ شد."})
