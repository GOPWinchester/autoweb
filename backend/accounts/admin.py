from django.contrib import admin
from django.contrib.auth.admin import UserAdmin
from .models import AuthToken, CustomUser


@admin.register(CustomUser)
class CustomUserAdmin(UserAdmin):
    fieldsets = UserAdmin.fieldsets + (
        ("اطلاعات تغذیه و کیف پول", {"fields": ("role", "student_number", "balance")}),
    )
    add_fieldsets = UserAdmin.add_fieldsets + (
        ("اطلاعات تغذیه و کیف پول", {"fields": ("role", "student_number", "balance")}),
    )
    list_display = ("username", "first_name", "last_name", "role", "student_number", "balance", "is_staff")
    list_filter = ("role", "is_staff", "is_active")


@admin.register(AuthToken)
class AuthTokenAdmin(admin.ModelAdmin):
    list_display = ("user", "remember_me", "created_at", "expires_at")
    readonly_fields = ("token_hash", "created_at")
