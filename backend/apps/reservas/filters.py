from datetime import datetime, time, timedelta

from django_filters.rest_framework import CharFilter, ChoiceFilter, DateFilter, FilterSet, NumberFilter

from .models import Reserva, StatusReserva
from .services import fuso_organizacao


class ReservaFilter(FilterSet):
    status = ChoiceFilter(choices=StatusReserva.choices)
    recurso = NumberFilter(field_name="recurso_id")
    local = NumberFilter(field_name="recurso__local_id")
    servico = NumberFilter(field_name="servico_id")
    contato_nome = CharFilter(field_name="contato_nome", lookup_expr="icontains")
    data = DateFilter(method="filtrar_data")

    def filtrar_data(self, queryset, name, value):
        fuso = fuso_organizacao()
        inicio = datetime.combine(value, time.min, tzinfo=fuso)
        amanha = datetime.combine(value + timedelta(days=1), time.min, tzinfo=fuso)
        return queryset.filter(inicio__gte=inicio, inicio__lt=amanha)

    class Meta:
        model = Reserva
        fields = ["status", "recurso", "local", "servico", "contato_nome"]
