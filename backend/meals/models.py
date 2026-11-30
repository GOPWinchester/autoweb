from decimal import Decimal
from django.conf import settings
from django.core.validators import MinValueValidator
from django.db import models
from django.db.models import Q


class DiningHall(models.Model):
    code = models.SlugField(max_length=32, unique=True)
    name = models.CharField(max_length=120)
    is_active = models.BooleanField(default=True)

    class Meta:
        ordering = ("id",)

    def __str__(self):
        return self.name


class FoodItem(models.Model):
    class MealType(models.TextChoices):
        BREAKFAST = "breakfast", "صبحانه"
        LUNCH = "lunch", "ناهار"
        DINNER = "dinner", "شام"

    code = models.SlugField(max_length=48, unique=True)
    name = models.CharField(max_length=160)
    meal_type = models.CharField(max_length=12, choices=MealType.choices)
    default_price = models.DecimalField(
        max_digits=12,
        decimal_places=0,
        default=Decimal("10000"),
        validators=[MinValueValidator(Decimal("0"))],
    )
    is_active = models.BooleanField(default=True)

    class Meta:
        ordering = ("meal_type", "id")

    def __str__(self):
        return self.name


class MealOption(models.Model):
    class MealType(models.TextChoices):
        BREAKFAST = "breakfast", "صبحانه"
        LUNCH = "lunch", "ناهار"
        DINNER = "dinner", "شام"

    day = models.DateField()
    meal_type = models.CharField(max_length=12, choices=MealType.choices)
    variant = models.CharField(max_length=48)
    title = models.CharField(max_length=160)
    dining_hall = models.ForeignKey(
        DiningHall,
        on_delete=models.PROTECT,
        related_name="meal_options",
        null=True,
        blank=True,
    )
    food_item = models.ForeignKey(
        FoodItem,
        on_delete=models.SET_NULL,
        related_name="meal_options",
        null=True,
        blank=True,
    )
    price = models.DecimalField(max_digits=12, decimal_places=0, default=Decimal("100"))
    no_show_penalty = models.DecimalField(max_digits=12, decimal_places=0, default=Decimal("100"))
    stock = models.PositiveIntegerField(default=10)
    booking_deadline = models.DateTimeField()
    serving_end = models.DateTimeField()
    is_active = models.BooleanField(default=True)

    class Meta:
        ordering = ("day", "meal_type", "variant", "dining_hall_id")
        constraints = [
            models.UniqueConstraint(
                fields=("day", "meal_type", "variant", "dining_hall"),
                name="unique_meal_variant_day_hall",
            )
        ]

    def __str__(self):
        hall = f" ({self.dining_hall.name})" if self.dining_hall else ""
        return f"{self.day} {self.get_meal_type_display()} {self.title}{hall}"


class Reservation(models.Model):
    class Status(models.TextChoices):
        RESERVED = "reserved", "رزرو شده"
        EATEN = "eaten", "تحویل شده"
        NO_SHOW = "no_show", "عدم مراجعه"
        CANCELLED = "cancelled", "لغو شده"

    code = models.CharField(max_length=20, unique=True, blank=True)
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name="reservations",
    )
    option = models.ForeignKey(
        MealOption,
        on_delete=models.PROTECT,
        related_name="reservations",
    )
    dining_hall = models.ForeignKey(
        DiningHall,
        on_delete=models.PROTECT,
        related_name="reservations",
        null=True,
        blank=True,
    )
    day = models.DateField()
    meal_type = models.CharField(max_length=12, choices=MealOption.MealType.choices)
    price_paid = models.DecimalField(max_digits=12, decimal_places=0)
    penalty_amount = models.DecimalField(max_digits=12, decimal_places=0, default=Decimal("0"))
    status = models.CharField(max_length=12, choices=Status.choices, default=Status.RESERVED)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=("user", "day", "meal_type"),
                condition=~Q(status="cancelled"),
                name="one_active_reservation_user_day_meal",
            )
        ]
        ordering = ("-created_at",)

    def save(self, *args, **kwargs):
        super().save(*args, **kwargs)
        if not self.code:
            self.code = f"R-{self.pk:04d}"
            super().save(update_fields=["code"])

    def to_dict(self):
        meal_labels = dict(MealOption.MealType.choices)
        hall_name = (
            self.dining_hall.name
            if self.dining_hall
            else (self.option.dining_hall.name if self.option.dining_hall else "سلف مرکزی")
        )
        return {
            "id": self.pk,
            "code": self.code,
            "key": f"{self.day.isoformat()}/{self.meal_type}",
            "registeredAt": self.created_at.isoformat(),
            "mealDate": self.day.isoformat(),
            "mealType": self.meal_type,
            "mealTitle": meal_labels.get(self.meal_type, self.meal_type),
            "foodName": self.option.title,
            "hallName": hall_name,
            "price": int(self.price_paid),
            "status": self.status,
            "cancelled": self.status == self.Status.CANCELLED,
            "studentName": f"{self.user.first_name} {self.user.last_name}".strip() or self.user.username,
            "studentNumber": self.user.student_number or "",
        }


class PaymentOrder(models.Model):
    class Status(models.TextChoices):
        CREATED = "created", "ایجاد شده"
        PENDING = "pending", "در انتظار"
        PAID = "paid", "پرداخت شده"
        FAILED = "failed", "ناموفق"

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name="payment_orders",
    )
    amount = models.DecimalField(max_digits=14, decimal_places=0)
    authority = models.CharField(max_length=64, unique=True, null=True, blank=True)
    ref_id = models.CharField(max_length=64, blank=True)
    status = models.CharField(max_length=12, choices=Status.choices, default=Status.CREATED)
    sandbox = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ("-created_at",)


class WalletEntry(models.Model):
    class Kind(models.TextChoices):
        TOPUP = "topup", "شارژ"
        RESERVATION = "reservation", "رزرو"
        REFUND = "refund", "بازگشت وجه"
        PENALTY = "penalty", "جریمه"

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name="wallet_entries",
    )
    kind = models.CharField(max_length=12, choices=Kind.choices)
    amount = models.DecimalField(max_digits=14, decimal_places=0)
    balance_after = models.DecimalField(max_digits=14, decimal_places=0)
    key = models.CharField(max_length=100, unique=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ("-created_at",)

    def to_dict(self):
        return {
            "id": self.pk,
            "kind": self.kind,
            "kindLabel": self.get_kind_display(),
            "amount": int(self.amount),
            "balanceAfter": int(self.balance_after),
            "key": self.key,
            "createdAt": self.created_at.isoformat(),
        }


class MealDelegation(models.Model):
    class Status(models.TextChoices):
        PENDING = "pending", "در انتظار تأیید نماینده"
        APPROVED = "approved", "تأیید شده"
        CANCELLED = "cancelled", "لغو شده"
        DECLINED = "declined", "رد شده"

    owner = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name="outgoing_delegations",
    )
    representative = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        related_name="incoming_delegations",
        null=True,
        blank=True,
    )
    representative_number = models.CharField(max_length=32, db_index=True)
    date = models.DateField()
    meal = models.CharField(max_length=24)
    status = models.CharField(max_length=12, choices=Status.choices, default=Status.PENDING)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ("-created_at",)

    def to_dict(self):
        owner_name = f"{self.owner.first_name} {self.owner.last_name}".strip() or self.owner.username
        return {
            "id": str(self.pk),
            "ownerNumber": self.owner.student_number or "",
            "ownerName": owner_name,
            "representativeNumber": self.representative_number,
            "date": self.date.isoformat(),
            "meal": self.meal,
            "status": self.status,
            "createdAt": self.created_at.isoformat(),
        }


class InventoryItem(models.Model):
    name = models.CharField(max_length=120, unique=True)
    unit = models.CharField(max_length=32, default="کیلوگرم")
    quantity = models.DecimalField(max_digits=12, decimal_places=2, default=Decimal("0"))
    min_threshold = models.DecimalField(max_digits=12, decimal_places=2, default=Decimal("10"))
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ("id",)

    def to_dict(self):
        return {
            "id": self.pk,
            "name": self.name,
            "unit": self.unit,
            "quantity": float(self.quantity),
            "minThreshold": float(self.min_threshold),
            "lowStock": self.quantity <= self.min_threshold,
            "updatedAt": self.updated_at.isoformat(),
        }


class StockMovement(models.Model):
    class MovementType(models.TextChoices):
        INBOUND = "in", "ورود کالا"
        OUTBOUND = "out", "خروج کالا"

    item = models.ForeignKey(InventoryItem, on_delete=models.PROTECT, related_name="movements")
    movement_type = models.CharField(max_length=8, choices=MovementType.choices)
    quantity = models.DecimalField(max_digits=12, decimal_places=2)
    note = models.CharField(max_length=200, blank=True)
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ("-created_at",)

    def to_dict(self):
        return {
            "id": self.pk,
            "itemId": self.item_id,
            "itemName": self.item.name,
            "unit": self.item.unit,
            "movementType": self.movement_type,
            "movementLabel": self.get_movement_type_display(),
            "quantity": float(self.quantity),
            "note": self.note,
            "createdBy": f"{self.created_by.first_name} {self.created_by.last_name}".strip()
            or self.created_by.username,
            "createdAt": self.created_at.isoformat(),
        }


class SupplyRequest(models.Model):
    class Status(models.TextChoices):
        PENDING = "pending", "در انتظار بررسی"
        APPROVED = "approved", "تأیید شده"
        DELIVERED = "delivered", "تحویل شده"

    item = models.ForeignKey(InventoryItem, on_delete=models.PROTECT, related_name="supply_requests")
    quantity = models.DecimalField(max_digits=12, decimal_places=2)
    note = models.CharField(max_length=200, blank=True)
    status = models.CharField(max_length=12, choices=Status.choices, default=Status.PENDING)
    requested_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ("-created_at",)

    def to_dict(self):
        return {
            "id": self.pk,
            "itemId": self.item_id,
            "itemName": self.item.name,
            "unit": self.item.unit,
            "quantity": float(self.quantity),
            "note": self.note,
            "status": self.status,
            "statusLabel": self.get_status_display(),
            "requestedBy": f"{self.requested_by.first_name} {self.requested_by.last_name}".strip()
            or self.requested_by.username,
            "createdAt": self.created_at.isoformat(),
        }
