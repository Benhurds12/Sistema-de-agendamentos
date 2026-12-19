from django.contrib import admin

from .models import Ocupacao, Recurso, RegraExpediente, Reserva


class RegraExpedienteInline(admin.TabularInline):
    model = RegraExpediente
    extra = 0


@admin.register(Recurso)
class RecursoAdmin(admin.ModelAdmin):
    list_display = ("nome", "tipo", "local", "ativo")
    list_filter = ("tipo", "ativo", "local")
    search_fields = ("nome",)
    inlines = [RegraExpedienteInline]

    def get_readonly_fields(self, request, obj=None):
        return ("local",) if obj else ()


class RegistroAgendaAdmin(admin.ModelAdmin):
    def has_add_permission(self, request):
        return False

    def has_change_permission(self, request, obj=None):
        return False

    def has_delete_permission(self, request, obj=None):
        return False


@admin.register(Ocupacao)
class OcupacaoAdmin(RegistroAgendaAdmin):
    list_display = ("recurso", "tipo", "periodo", "liberada_em", "criado_em")
    list_filter = ("tipo", "recurso")


@admin.register(Reserva)
class ReservaAdmin(RegistroAgendaAdmin):
    list_display = ("contato_nome", "recurso", "servico", "inicio", "fim", "status", "origem")
    list_filter = ("status", "origem", "recurso")
    search_fields = ("contato_nome", "contato_email", "contato_telefone")
    date_hierarchy = "inicio"
