from decimal import Decimal
import json
from django.contrib.auth import get_user_model
from django.test import Client, TestCase
from django.utils import timezone

from accounts.models import CustomUser
from meals.models import InventoryItem
from meals.views import _ensure_schedule_options, _week_saturday


class NutritionApiTests(TestCase):
    def setUp(self):
        self.client = Client()
        User = get_user_model()
        self.student = User.objects.create_user(
            username="student1",
            password="password123",
            first_name="کیارش",
            last_name="حیدری",
            role=CustomUser.Role.STUDENT,
            student_number="401123456",
            balance=Decimal("38000"),
        )
        self.peer = User.objects.create_user(
            username="student2",
            password="password123",
            first_name="سارا",
            last_name="احمدی",
            role=CustomUser.Role.STUDENT,
            student_number="401654321",
            balance=Decimal("50000"),
        )
        self.manager = User.objects.create_user(
            username="manager",
            password="password123",
            first_name="رضا",
            last_name="محمدی",
            role=CustomUser.Role.MANAGER,
        )
        self.start_day = _week_saturday(timezone.localdate())
        _ensure_schedule_options(self.start_day, num_days=13)
        InventoryItem.objects.create(name="برنج", unit="کیلوگرم", quantity=Decimal("50"))

    def _login(self, username, password="password123"):
        resp = self.client.post(
            "/api/auth/login/",
            data=json.dumps({"username": username, "password": password}),
            content_type="application/json",
        )
        self.assertEqual(resp.status_code, 200)
        return resp.json()["token"]

    def test_student_reserve_cancel_and_topup(self):
        token = self._login("student1")
        headers = {"HTTP_AUTHORIZATION": f"Bearer {token}"}

        schedule_resp = self.client.get("/api/meals/schedule/", **headers)
        self.assertEqual(schedule_resp.status_code, 200)

        reserve_resp = self.client.post(
            "/api/meals/reservations/",
            data=json.dumps(
                {
                    "mealDate": self.start_day.isoformat(),
                    "mealType": "lunch",
                    "foodId": "chicken",
                    "hallId": "central",
                }
            ),
            content_type="application/json",
            **headers,
        )
        self.assertEqual(reserve_resp.status_code, 201)
        data = reserve_resp.json()
        self.assertEqual(data["walletBalance"], 20000)

        cancel_resp = self.client.post(
            f"/api/meals/reservations/{data['reservation']['code']}/cancel/",
            **headers,
        )
        self.assertEqual(cancel_resp.status_code, 200)
        self.assertEqual(cancel_resp.json()["walletBalance"], 38000)

        topup_resp = self.client.post(
            "/api/wallet/topup/",
            data=json.dumps({"amount": 25000}),
            content_type="application/json",
            **headers,
        )
        self.assertEqual(topup_resp.status_code, 201)
        self.assertEqual(topup_resp.json()["walletBalance"], 63000)

    def test_role_guard_blocks_student_from_manager_endpoints(self):
        token = self._login("student1")
        resp = self.client.get(
            "/api/manager/overview/",
            HTTP_AUTHORIZATION=f"Bearer {token}",
        )
        self.assertEqual(resp.status_code, 403)

        manager_token = self._login("manager")
        ok = self.client.get(
            "/api/manager/overview/",
            HTTP_AUTHORIZATION=f"Bearer {manager_token}",
        )
        self.assertEqual(ok.status_code, 200)
