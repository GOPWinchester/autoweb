from decimal import Decimal
from django.conf import settings
from django.db import models
class MealOption(models.Model):
    class MealType(models.TextChoices):
        BREAKFAST="breakfast","صبحانه"
        LUNCH="lunch","ناهار"
        DINNER="dinner","شام"
    day=models.DateField()
    meal_type=models.CharField(max_length=12,choices=MealType.choices)
    variant=models.CharField(max_length=8)
    title=models.CharField(max_length=160)
    price=models.DecimalField(max_digits=12,decimal_places=0,default=Decimal("100"))
    no_show_penalty=models.DecimalField(max_digits=12,decimal_places=0,default=Decimal("100"))
    booking_deadline=models.DateTimeField()
    serving_end=models.DateTimeField()
    is_active=models.BooleanField(default=True)
    class Meta:
        ordering=("day","meal_type","variant")
        constraints=[models.UniqueConstraint(fields=("day","meal_type","variant"),name="unique_meal_variant_day")]
    def __str__(self): return f"{self.day} {self.get_meal_type_display()} {self.variant}"
class Reservation(models.Model):
    class Status(models.TextChoices):
        RESERVED="reserved","رزرو شده"
        EATEN="eaten","تحویل شده"
        NO_SHOW="no_show","عدم مراجعه"
    user=models.ForeignKey(settings.AUTH_USER_MODEL,on_delete=models.PROTECT,related_name="reservations")
    option=models.ForeignKey(MealOption,on_delete=models.PROTECT,related_name="reservations")
    day=models.DateField()
    meal_type=models.CharField(max_length=12,choices=MealOption.MealType.choices)
    price_paid=models.DecimalField(max_digits=12,decimal_places=0)
    penalty_amount=models.DecimalField(max_digits=12,decimal_places=0,default=Decimal("0"))
    status=models.CharField(max_length=12,choices=Status.choices,default=Status.RESERVED)
    created_at=models.DateTimeField(auto_now_add=True)
    class Meta:
        constraints=[models.UniqueConstraint(fields=("user","day","meal_type"),name="one_reservation_user_day_meal")]
        ordering=("day","meal_type")
class PaymentOrder(models.Model):
    class Status(models.TextChoices):
        CREATED="created","ایجاد شده"
        PENDING="pending","در انتظار"
        PAID="paid","پرداخت شده"
        FAILED="failed","ناموفق"
    user=models.ForeignKey(settings.AUTH_USER_MODEL,on_delete=models.PROTECT,related_name="payment_orders")
    amount=models.DecimalField(max_digits=14,decimal_places=0)
    authority=models.CharField(max_length=64,unique=True,null=True,blank=True)
    ref_id=models.CharField(max_length=64,blank=True)
    status=models.CharField(max_length=12,choices=Status.choices,default=Status.CREATED)
    sandbox=models.BooleanField(default=True)
    created_at=models.DateTimeField(auto_now_add=True)
class WalletEntry(models.Model):
    class Kind(models.TextChoices):
        TOPUP="topup","شارژ"
        RESERVATION="reservation","رزرو"
        PENALTY="penalty","جریمه"
    user=models.ForeignKey(settings.AUTH_USER_MODEL,on_delete=models.PROTECT,related_name="wallet_entries")
    kind=models.CharField(max_length=12,choices=Kind.choices)
    amount=models.DecimalField(max_digits=14,decimal_places=0)
    balance_after=models.DecimalField(max_digits=14,decimal_places=0)
    key=models.CharField(max_length=100,unique=True)
    created_at=models.DateTimeField(auto_now_add=True)
    class Meta: ordering=("-created_at",)
