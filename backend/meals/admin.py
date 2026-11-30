from django.contrib import admin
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


@admin.register(DiningHall)
class DiningHallAdmin(admin.ModelAdmin):
    list_display = ("code", "name", "is_active")


@admin.register(FoodItem)
class FoodItemAdmin(admin.ModelAdmin):
    list_display = ("code", "name", "meal_type", "default_price", "is_active")
    list_filter = ("meal_type", "is_active")


@admin.register(MealOption)
class MealOptionAdmin(admin.ModelAdmin):
    list_display = ("day", "meal_type", "variant", "title", "dining_hall", "price", "stock", "is_active")
    list_filter = ("meal_type", "day", "dining_hall", "is_active")


@admin.register(Reservation)
class ReservationAdmin(admin.ModelAdmin):
    list_display = ("code", "user", "day", "meal_type", "option", "dining_hall", "status", "price_paid")
    list_filter = ("status", "meal_type", "day")


@admin.register(PaymentOrder)
class PaymentOrderAdmin(admin.ModelAdmin):
    list_display = ("user", "amount", "status", "authority", "ref_id", "created_at")
    readonly_fields = ("authority", "ref_id")


@admin.register(WalletEntry)
class WalletEntryAdmin(admin.ModelAdmin):
    list_display = ("user", "kind", "amount", "balance_after", "key", "created_at")
    readonly_fields = ("user", "kind", "amount", "balance_after", "key", "created_at")


@admin.register(MealDelegation)
class MealDelegationAdmin(admin.ModelAdmin):
    list_display = ("owner", "representative_number", "date", "meal", "status", "created_at")
    list_filter = ("status", "meal", "date")


@admin.register(InventoryItem)
class InventoryItemAdmin(admin.ModelAdmin):
    list_display = ("name", "quantity", "unit", "min_threshold", "updated_at")


@admin.register(StockMovement)
class StockMovementAdmin(admin.ModelAdmin):
    list_display = ("item", "movement_type", "quantity", "created_by", "created_at")


@admin.register(SupplyRequest)
class SupplyRequestAdmin(admin.ModelAdmin):
    list_display = ("item", "quantity", "status", "requested_by", "created_at")
