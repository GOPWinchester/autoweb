from decimal import Decimal
from django.contrib.auth.models import AbstractUser
from django.core.validators import MinValueValidator
from django.db import models
class CustomUser(AbstractUser):
    balance=models.DecimalField(max_digits=14,decimal_places=0,default=Decimal("0"),validators=[MinValueValidator(Decimal("0"))],verbose_name="موجودی (ریال)")
    def __str__(self): return self.username
