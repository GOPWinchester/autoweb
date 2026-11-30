from django.contrib import admin
from .models import MealOption,PaymentOrder,Reservation,WalletEntry
@admin.register(MealOption)
class MealOptionAdmin(admin.ModelAdmin): list_display=("day","meal_type","variant","title","price","is_active"); list_filter=("meal_type","day","is_active")
@admin.register(Reservation)
class ReservationAdmin(admin.ModelAdmin): list_display=("user","day","meal_type","option","status","price_paid"); list_filter=("status","meal_type","day")
@admin.register(PaymentOrder)
class PaymentOrderAdmin(admin.ModelAdmin): list_display=("user","amount","status","authority","ref_id","created_at"); readonly_fields=("authority","ref_id")
@admin.register(WalletEntry)
class WalletEntryAdmin(admin.ModelAdmin): list_display=("user","kind","amount","balance_after","key","created_at"); readonly_fields=("user","kind","amount","balance_after","key","created_at")
