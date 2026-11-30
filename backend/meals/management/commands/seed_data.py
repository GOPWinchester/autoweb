from decimal import Decimal
import os
from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand
from django.utils import timezone

from accounts.models import CustomUser
from meals.models import InventoryItem
from meals.views import _ensure_schedule_options, _week_saturday


class Command(BaseCommand):
    help = "Seed initial users, dining halls, 2-week meal schedule, and warehouse inventory."

    def handle(self, *args, **options):
        User = get_user_model()
        default_password = os.getenv("SEED_DEFAULT_PASSWORD", "123456")

        demo_users = [
            {
                "username": "student1",
                "first_name": "کیارش",
                "last_name": "حیدری",
                "role": CustomUser.Role.STUDENT,
                "student_number": "401123456",
                "balance": Decimal("38000"),
                "email": "student1@example.edu",
            },
            {
                "username": "student2",
                "first_name": "سارا",
                "last_name": "احمدی",
                "role": CustomUser.Role.STUDENT,
                "student_number": "401654321",
                "balance": Decimal("52000"),
                "email": "student2@example.edu",
            },
            {
                "username": "manager",
                "first_name": "رضا",
                "last_name": "محمدی",
                "role": CustomUser.Role.MANAGER,
                "student_number": None,
                "balance": Decimal("0"),
                "email": "manager@example.edu",
            },
            {
                "username": "warehouse",
                "first_name": "مهدی",
                "last_name": "کریمی",
                "role": CustomUser.Role.WAREHOUSE,
                "student_number": None,
                "balance": Decimal("0"),
                "email": "warehouse@example.edu",
            },
        ]

        for data in demo_users:
            user, created = User.objects.get_or_create(
                username=data["username"],
                defaults={
                    "first_name": data["first_name"],
                    "last_name": data["last_name"],
                    "role": data["role"],
                    "student_number": data["student_number"],
                    "balance": data["balance"],
                    "email": data["email"],
                    "is_staff": data["role"] == CustomUser.Role.MANAGER,
                },
            )
            if created:
                user.set_password(default_password)
                user.save(update_fields=["password"])

        today = timezone.localdate()
        _ensure_schedule_options(_week_saturday(today), num_days=13)

        inventory_seed = [
            ("برنج ایرانی", "کیلوگرم", Decimal("180"), Decimal("50")),
            ("مرغ تازه", "کیلوگرم", Decimal("45"), Decimal("40")),
            ("روغن خوراکی", "لیتر", Decimal("22"), Decimal("25")),
            ("عدس", "کیلوگرم", Decimal("35"), Decimal("15")),
            ("ماکارونی", "بسته", Decimal("90"), Decimal("30")),
        ]
        for name, unit, qty, threshold in inventory_seed:
            InventoryItem.objects.get_or_create(
                name=name,
                defaults={"unit": unit, "quantity": qty, "min_threshold": threshold},
            )

        self.stdout.write(self.style.SUCCESS("Seed data created successfully."))
