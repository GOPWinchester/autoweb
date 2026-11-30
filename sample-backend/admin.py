from django.contrib import admin
from django.contrib.auth.admin import UserAdmin
from .models import CustomUser
@admin.register(CustomUser)
class CustomUserAdmin(UserAdmin):
    fieldsets=UserAdmin.fieldsets+(("Wallet",{"fields":("balance",)}),)
    add_fieldsets=UserAdmin.add_fieldsets+(("Wallet",{"fields":("balance",)}),)
    list_display=("username","email","balance","is_staff")
