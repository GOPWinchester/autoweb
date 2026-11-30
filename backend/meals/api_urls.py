from django.urls import path
from . import views

urlpatterns = [
    path("meals/schedule/", views.api_schedule, name="api_schedule"),
    path("meals/reservations/", views.api_create_reservation, name="api_create_reservation"),
    path(
        "meals/reservations/<str:code>/cancel/",
        views.api_cancel_reservation,
        name="api_cancel_reservation",
    ),
    path("meals/reservations/history/", views.api_reservation_history, name="api_reservation_history"),
    path("wallet/", views.api_wallet, name="api_wallet"),
    path("wallet/topup/", views.api_wallet_topup, name="api_wallet_topup"),
    path("delegations/", views.api_delegations, name="api_delegations"),
    path("delegations/<int:delegation_id>/", views.api_delegation_update, name="api_delegation_update"),
    path("manager/overview/", views.api_manager_overview, name="api_manager_overview"),
    path("manager/foods/", views.api_manager_foods, name="api_manager_foods"),
    path("manager/program/", views.api_manager_program, name="api_manager_program"),
    path("manager/orders/", views.api_manager_orders, name="api_manager_orders"),
    path("warehouse/overview/", views.api_warehouse_overview, name="api_warehouse_overview"),
    path("warehouse/goods/", views.api_warehouse_goods, name="api_warehouse_goods"),
    path("warehouse/movements/", views.api_warehouse_movement, name="api_warehouse_movement"),
    path(
        "warehouse/supply-requests/",
        views.api_warehouse_supply_requests,
        name="api_warehouse_supply_requests",
    ),
]
