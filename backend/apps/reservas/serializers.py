from rest_framework import serializers

from apps.clientes.models import Cliente
from apps.locais.agenda import atendimentos_legados_futuros
from apps.locais.models import Local
from apps.tipos_atendimento.models import TipoAtendimento

from .models import (
    Ocupacao,
    OrigemReserva,
    Recurso,
    RegraExpediente,
    Reserva,
    StatusReserva,
)
from .services import criar_bloqueio, criar_reserva, fuso_organizacao, instante_utc


class DataHoraAgendaField(serializers.DateTimeField):
    def enforce_timezone(self, value):
        try:
            return instante_utc(value, fuso_organizacao())
        except ValueError as exc:
            raise serializers.ValidationError(str(exc)) from exc


class RegraExpedienteSerializer(serializers.ModelSerializer):
    dia_semana_display = serializers.CharField(source="get_dia_semana_display", read_only=True)

    class Meta:
        model = RegraExpediente
        fields = [
            "id",
            "recurso",
            "dia_semana",
            "dia_semana_display",
            "hora_inicio",
            "hora_fim",
            "pausa_inicio",
            "pausa_fim",
            "ativo",
        ]

    def validate(self, attrs):
        hora_inicio = attrs.get("hora_inicio", getattr(self.instance, "hora_inicio", None))
        hora_fim = attrs.get("hora_fim", getattr(self.instance, "hora_fim", None))
        pausa_inicio = attrs.get("pausa_inicio", getattr(self.instance, "pausa_inicio", None))
        pausa_fim = attrs.get("pausa_fim", getattr(self.instance, "pausa_fim", None))

        if hora_inicio and hora_fim and hora_fim <= hora_inicio:
            raise serializers.ValidationError(
                {"hora_fim": ["A hora de fim deve ser posterior à hora de início."]}
            )

        if bool(pausa_inicio) != bool(pausa_fim):
            raise serializers.ValidationError(
                {"pausa_inicio": ["Informe início e fim da pausa juntos, ou deixe ambos vazios."]}
            )

        if pausa_inicio and pausa_fim:
            if pausa_fim <= pausa_inicio:
                raise serializers.ValidationError(
                    {"pausa_fim": ["O fim da pausa deve ser posterior ao início da pausa."]}
                )
            if hora_inicio and pausa_inicio <= hora_inicio:
                raise serializers.ValidationError(
                    {"pausa_inicio": ["A pausa deve começar após o início do expediente."]}
                )
            if hora_fim and pausa_fim >= hora_fim:
                raise serializers.ValidationError(
                    {"pausa_fim": ["A pausa deve terminar antes do fim do expediente."]}
                )

        return attrs


class RecursoSerializer(serializers.ModelSerializer):
    local_nome = serializers.CharField(source="local.nome", read_only=True)
    agenda_intervalos = serializers.BooleanField(source="local.agenda_intervalos", read_only=True)
    agenda_disponivel = serializers.SerializerMethodField()
    tipo_display = serializers.CharField(source="get_tipo_display", read_only=True)
    expedientes = RegraExpedienteSerializer(many=True, read_only=True)
    servicos = serializers.PrimaryKeyRelatedField(
        queryset=TipoAtendimento.objects.all(), many=True, required=False
    )

    class Meta:
        model = Recurso
        fields = [
            "id",
            "local",
            "local_nome",
            "agenda_intervalos",
            "agenda_disponivel",
            "nome",
            "tipo",
            "tipo_display",
            "descricao",
            "servicos",
            "ativo",
            "expedientes",
            "criado_em",
            "atualizado_em",
        ]
        read_only_fields = ["id", "local_nome", "tipo_display", "expedientes", "criado_em", "atualizado_em"]

    def validate_local(self, local):
        if self.instance is not None and local.pk != self.instance.local_id:
            raise serializers.ValidationError("Crie outro recurso para uma unidade diferente.")
        return local

    def get_agenda_disponivel(self, obj):
        if not obj.ativo or not obj.local.ativo:
            return False
        if obj.local.agenda_intervalos:
            return True
        legado_pendente = getattr(obj, "legado_pendente", None)
        if legado_pendente is None:
            legado_pendente = atendimentos_legados_futuros(obj.local_id).exists()
        return not legado_pendente


class BloqueioSerializer(serializers.ModelSerializer):
    recurso_nome = serializers.CharField(source="recurso.nome", read_only=True)
    inicio = serializers.SerializerMethodField()
    fim = serializers.SerializerMethodField()

    class Meta:
        model = Ocupacao
        fields = ["id", "recurso", "recurso_nome", "inicio", "fim", "motivo", "liberada_em", "criado_em"]
        read_only_fields = fields

    def get_inicio(self, obj: Ocupacao):
        return obj.periodo.lower if obj.periodo else None

    def get_fim(self, obj: Ocupacao):
        return obj.periodo.upper if obj.periodo else None


class BloqueioCreateSerializer(serializers.Serializer):
    recurso = serializers.PrimaryKeyRelatedField(queryset=Recurso.objects.all())
    inicio = DataHoraAgendaField()
    fim = DataHoraAgendaField()
    motivo = serializers.CharField(required=False, allow_blank=True, default="")

    def create(self, validated_data):
        return criar_bloqueio(
            recurso=validated_data["recurso"],
            inicio=validated_data["inicio"],
            fim=validated_data["fim"],
            motivo=validated_data.get("motivo", ""),
        )


class ReservaSerializer(serializers.ModelSerializer):
    recurso_nome = serializers.CharField(source="recurso.nome", read_only=True)
    local = serializers.IntegerField(source="recurso.local_id", read_only=True)
    local_nome = serializers.CharField(source="recurso.local.nome", read_only=True)
    servico_nome = serializers.CharField(source="servico.nome", read_only=True)
    status_display = serializers.CharField(source="get_status_display", read_only=True)
    origem_display = serializers.CharField(source="get_origem_display", read_only=True)

    class Meta:
        model = Reserva
        fields = [
            "id",
            "recurso",
            "recurso_nome",
            "local",
            "local_nome",
            "servico",
            "servico_nome",
            "cliente",
            "contato_nome",
            "contato_telefone",
            "contato_email",
            "inicio",
            "fim",
            "duracao_minutos",
            "status",
            "status_display",
            "origem",
            "origem_display",
            "observacoes",
            "motivo_cancelamento",
            "relatorio",
            "token_publico",
            "token_expira_em",
            "criado_em",
        ]
        read_only_fields = fields


class ReservaCreatePainelSerializer(serializers.Serializer):
    recurso = serializers.PrimaryKeyRelatedField(queryset=Recurso.objects.all())
    servico = serializers.PrimaryKeyRelatedField(queryset=TipoAtendimento.objects.all())
    inicio = DataHoraAgendaField()
    cliente = serializers.PrimaryKeyRelatedField(
        queryset=Cliente.objects.all(), required=False, allow_null=True
    )
    contato_nome = serializers.CharField(max_length=150, required=False, allow_blank=True, default="")
    contato_telefone = serializers.CharField(max_length=30, required=False, allow_blank=True, default="")
    contato_email = serializers.EmailField(required=False, allow_blank=True, default="")
    observacoes = serializers.CharField(required=False, allow_blank=True, default="")

    def create(self, validated_data):
        cliente = validated_data.get("cliente")
        contato_nome = validated_data.get("contato_nome") or (cliente.nome if cliente else "")
        contato_telefone = validated_data.get("contato_telefone") or (
            cliente.telefone if cliente else ""
        )
        contato_email = validated_data.get("contato_email") or (cliente.email if cliente else "")

        reserva, _ = criar_reserva(
            recurso=validated_data["recurso"],
            servico=validated_data["servico"],
            inicio=validated_data["inicio"],
            cliente=cliente,
            contato_nome=contato_nome,
            contato_telefone=contato_telefone,
            contato_email=contato_email,
            observacoes=validated_data.get("observacoes", ""),
            origem=OrigemReserva.PAINEL,
        )
        return reserva


class RemarcarReservaSerializer(serializers.Serializer):
    inicio = DataHoraAgendaField()
    recurso = serializers.PrimaryKeyRelatedField(
        queryset=Recurso.objects.all(), required=False, allow_null=True
    )


class AlterarStatusReservaSerializer(serializers.Serializer):
    status = serializers.ChoiceField(choices=StatusReserva.choices)
    motivo = serializers.CharField(required=False, allow_blank=True, default="")
    relatorio = serializers.CharField(required=False, allow_blank=True, default="")


class CancelarReservaSerializer(serializers.Serializer):
    motivo = serializers.CharField(required=False, allow_blank=True, default="")


# --- Serializers estritamente públicos do Portal ---


class LocalPublicoSerializer(serializers.ModelSerializer):
    class Meta:
        model = Local
        fields = ["id", "nome", "endereco", "descricao"]


class ServicoPublicoSerializer(serializers.ModelSerializer):
    class Meta:
        model = TipoAtendimento
        fields = ["id", "nome", "descricao", "duracao_minutos"]


class RecursoPublicoSerializer(serializers.ModelSerializer):
    local_nome = serializers.CharField(source="local.nome", read_only=True)
    servicos = serializers.PrimaryKeyRelatedField(many=True, read_only=True)

    class Meta:
        model = Recurso
        fields = ["id", "local", "local_nome", "nome", "tipo", "descricao", "servicos"]


class ReservaPublicaCreateSerializer(serializers.Serializer):
    recurso = serializers.PrimaryKeyRelatedField(queryset=Recurso.objects.all())
    servico = serializers.PrimaryKeyRelatedField(queryset=TipoAtendimento.objects.all())
    inicio = DataHoraAgendaField()
    contato_nome = serializers.CharField(max_length=150)
    contato_telefone = serializers.CharField(max_length=30, required=False, allow_blank=True, default="")
    contato_email = serializers.EmailField(required=False, allow_blank=True, default="")
    observacoes = serializers.CharField(required=False, allow_blank=True, default="")
    chave_idempotencia = serializers.CharField(max_length=100, required=False, allow_blank=True, default="")


class ReservaPublicaComprovanteSerializer(serializers.ModelSerializer):
    recurso_nome = serializers.CharField(source="recurso.nome", read_only=True)
    local_nome = serializers.CharField(source="recurso.local.nome", read_only=True)
    local_endereco = serializers.CharField(source="recurso.local.endereco", read_only=True)
    servico_nome = serializers.CharField(source="servico.nome", read_only=True)
    status_display = serializers.CharField(source="get_status_display", read_only=True)

    class Meta:
        model = Reserva
        fields = [
            "token_publico",
            "recurso_nome",
            "local_nome",
            "local_endereco",
            "servico_nome",
            "contato_nome",
            "inicio",
            "fim",
            "duracao_minutos",
            "status",
            "status_display",
            "token_expira_em",
        ]
        read_only_fields = fields
