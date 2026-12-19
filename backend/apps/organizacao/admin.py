from django.contrib import admin

from .models import Organizacao


@admin.register(Organizacao)
class OrganizacaoAdmin(admin.ModelAdmin):
    list_display = ("nome", "slug", "segmento", "cor_primaria", "ativa", "atualizado_em")
    list_filter = ("segmento", "ativa")
    search_fields = ("nome", "slug")
