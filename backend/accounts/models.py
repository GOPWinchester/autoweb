from decimal import Decimal
from django.conf import settings
from django.contrib.auth.models import AbstractUser
from django.core.validators import MinValueValidator
from django.db import models
from django.utils import timezone


class CustomUser(AbstractUser):
    class Role(models.TextChoices):
        STUDENT = "student", "دانشجو"
        MANAGER = "manager", "مدیر تغذیه"
        WAREHOUSE = "warehouse", "انباردار"

    role = models.CharField(
        max_length=16,
        choices=Role.choices,
        default=Role.STUDENT,
        verbose_name="نقش",
    )
    student_number = models.CharField(
        max_length=32,
        unique=True,
        null=True,
        blank=True,
        verbose_name="شماره دانشجویی",
    )
    balance = models.DecimalField(
        max_digits=14,
        decimal_places=0,
        default=Decimal("0"),
        validators=[MinValueValidator(Decimal("0"))],
        verbose_name="موجودی (تومان)",
    )

    def to_profile_dict(self):
        return {
            "id": self.pk,
            "username": self.username,
            "firstName": self.first_name or self.username,
            "lastName": self.last_name or "",
            "email": self.email,
            "role": self.role,
            "studentNumber": self.student_number or "",
            "walletBalance": int(self.balance),
        }

    def __str__(self):
        return self.username


class AuthToken(models.Model):
    """Server-side hashed opaque Bearer token for SPA authentication."""

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="auth_tokens",
    )
    token_hash = models.CharField(max_length=64, unique=True, db_index=True)
    remember_me = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)
    expires_at = models.DateTimeField()

    @property
    def is_expired(self):
        return timezone.now() >= self.expires_at

    def __str__(self):
        return f"Token({self.user_id})"
