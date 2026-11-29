-- =====================================================================
-- SIGET - Sistema Integral de Gestión de Existencias y Trazabilidad
-- Tornillería El Tornillo Maestro
-- Migración 001: esquema completo
--
-- Principios:
--   * La existencia de un producto NUNCA puede quedar negativa (CHECK).
--   * La existencia solo cambia acompañada de un movimiento que la respalde
--     (disparador de restricción diferido que concilia contra el historial).
--   * Los movimientos, las auditorías y la bitácora son de solo inserción:
--     los errores se corrigen con nuevos movimientos justificados.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Roles y usuarios
-- ---------------------------------------------------------------------
CREATE TABLE roles (
    id          SMALLINT     PRIMARY KEY,
    nombre      VARCHAR(20)  NOT NULL UNIQUE,
    descripcion TEXT         NOT NULL
);

INSERT INTO roles (id, nombre, descripcion) VALUES
    (1, 'ADMINISTRADOR', 'Administra referencias, movimientos, auditorías, ajustes y usuarios.'),
    (2, 'OPERADOR',      'Consulta inventario y registra entradas, salidas y conteos. No autoriza ajustes.');

CREATE TABLE usuarios (
    id             SERIAL        PRIMARY KEY,
    usuario        VARCHAR(40)   NOT NULL UNIQUE
                                 CHECK (usuario ~ '^[a-z0-9._-]{3,40}$'),
    nombre         VARCHAR(100)  NOT NULL CHECK (length(btrim(nombre)) >= 3),
    password_hash  VARCHAR(100)  NOT NULL,
    rol_id         SMALLINT      NOT NULL REFERENCES roles (id),
    activo         BOOLEAN       NOT NULL DEFAULT TRUE,
    creado_en      TIMESTAMPTZ   NOT NULL DEFAULT now(),
    actualizado_en TIMESTAMPTZ   NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------------
-- Catálogo
-- ---------------------------------------------------------------------
CREATE TABLE categorias (
    id          SERIAL       PRIMARY KEY,
    nombre      VARCHAR(50)  NOT NULL UNIQUE CHECK (length(btrim(nombre)) >= 3),
    descripcion TEXT
);

CREATE TABLE productos (
    id             SERIAL         PRIMARY KEY,
    codigo         VARCHAR(20)    NOT NULL UNIQUE
                                  CHECK (codigo ~ '^[A-Z0-9-]{3,20}$'),
    nombre         VARCHAR(120)   NOT NULL CHECK (length(btrim(nombre)) >= 3),
    categoria_id   INT            NOT NULL REFERENCES categorias (id),
    medida         VARCHAR(40)    NOT NULL CHECK (length(btrim(medida)) >= 1),
    material       VARCHAR(40)    NOT NULL CHECK (length(btrim(material)) >= 2),
    unidad_medida  VARCHAR(10)    NOT NULL
                                  CHECK (unidad_medida IN ('UNIDAD', 'CAJA', 'PAQUETE')),
    precio_compra  NUMERIC(12, 2) NOT NULL CHECK (precio_compra >= 0),
    precio_venta   NUMERIC(12, 2) NOT NULL CHECK (precio_venta >= 0),
    stock_minimo   INT            NOT NULL DEFAULT 0 CHECK (stock_minimo >= 0),
    existencia     INT            NOT NULL DEFAULT 0 CHECK (existencia >= 0),
    activo         BOOLEAN        NOT NULL DEFAULT TRUE,
    creado_en      TIMESTAMPTZ    NOT NULL DEFAULT now(),
    actualizado_en TIMESTAMPTZ    NOT NULL DEFAULT now()
);

CREATE INDEX productos_categoria_idx ON productos (categoria_id);
CREATE INDEX productos_nombre_idx    ON productos (lower(nombre));

-- ---------------------------------------------------------------------
-- Auditoría física (conteos)
-- ---------------------------------------------------------------------
CREATE TABLE auditorias (
    id          SERIAL       PRIMARY KEY,
    usuario_id  INT          NOT NULL REFERENCES usuarios (id),
    observacion TEXT,
    fecha       TIMESTAMPTZ  NOT NULL DEFAULT now()
);

CREATE TABLE auditoria_detalles (
    id                   SERIAL      PRIMARY KEY,
    auditoria_id         INT         NOT NULL REFERENCES auditorias (id),
    producto_id          INT         NOT NULL REFERENCES productos (id),
    existencia_sistema   INT         NOT NULL CHECK (existencia_sistema >= 0),
    conteo_fisico        INT         NOT NULL CHECK (conteo_fisico >= 0),
    diferencia           INT         GENERATED ALWAYS AS (conteo_fisico - existencia_sistema) STORED,
    observacion          TEXT,
    estado               VARCHAR(16) NOT NULL
                                     CHECK (estado IN ('SIN_DIFERENCIA', 'PENDIENTE', 'AJUSTADO')),
    ajustado_por         INT         REFERENCES usuarios (id),
    ajustado_en          TIMESTAMPTZ,
    justificacion_ajuste TEXT,
    UNIQUE (auditoria_id, producto_id),
    -- Si el conteo coincide no hay diferencia; si no coincide, queda pendiente o ajustada.
    CONSTRAINT detalle_estado_coherente CHECK (
        (conteo_fisico = existencia_sistema) = (estado = 'SIN_DIFERENCIA')
    ),
    -- Un ajuste siempre deja constancia de quién, cuándo y por qué.
    CONSTRAINT detalle_ajuste_completo CHECK (
        (estado = 'AJUSTADO') = (ajustado_por IS NOT NULL
                                 AND ajustado_en IS NOT NULL
                                 AND justificacion_ajuste IS NOT NULL)
    )
);

CREATE INDEX auditoria_detalles_producto_idx ON auditoria_detalles (producto_id);
CREATE INDEX auditoria_detalles_estado_idx   ON auditoria_detalles (estado);

-- ---------------------------------------------------------------------
-- Movimientos (trazabilidad, RF-04)
-- ---------------------------------------------------------------------
CREATE TABLE movimientos (
    id                    BIGSERIAL    PRIMARY KEY,
    producto_id           INT          NOT NULL REFERENCES productos (id),
    tipo                  VARCHAR(16)  NOT NULL
                                       CHECK (tipo IN ('ENTRADA', 'SALIDA', 'AJUSTE_ENTRADA', 'AJUSTE_SALIDA')),
    cantidad              INT          NOT NULL CHECK (cantidad > 0),
    existencia_anterior   INT          NOT NULL CHECK (existencia_anterior >= 0),
    existencia_resultante INT          NOT NULL CHECK (existencia_resultante >= 0),
    justificacion         TEXT         NOT NULL CHECK (length(btrim(justificacion)) >= 5),
    usuario_id            INT          NOT NULL REFERENCES usuarios (id),
    auditoria_detalle_id  INT          REFERENCES auditoria_detalles (id),
    fecha                 TIMESTAMPTZ  NOT NULL DEFAULT now(),
    -- La aritmética del movimiento siempre cuadra.
    CONSTRAINT movimiento_aritmetica CHECK (
        (tipo IN ('ENTRADA', 'AJUSTE_ENTRADA')
            AND existencia_resultante = existencia_anterior + cantidad)
        OR
        (tipo IN ('SALIDA', 'AJUSTE_SALIDA')
            AND existencia_resultante = existencia_anterior - cantidad)
    ),
    -- Solo los ajustes (y todos ellos) provienen de una diferencia de auditoría.
    CONSTRAINT movimiento_ajuste_con_auditoria CHECK (
        (tipo IN ('AJUSTE_ENTRADA', 'AJUSTE_SALIDA')) = (auditoria_detalle_id IS NOT NULL)
    )
);

CREATE INDEX movimientos_producto_idx ON movimientos (producto_id, id);
CREATE INDEX movimientos_fecha_idx    ON movimientos (fecha DESC);
CREATE INDEX movimientos_usuario_idx  ON movimientos (usuario_id);
-- Una diferencia de auditoría se ajusta una sola vez.
CREATE UNIQUE INDEX movimientos_un_ajuste_por_detalle
    ON movimientos (auditoria_detalle_id) WHERE auditoria_detalle_id IS NOT NULL;

-- ---------------------------------------------------------------------
-- Bitácora de seguridad (inicios de sesión, rechazos, accesos denegados)
-- ---------------------------------------------------------------------
CREATE TABLE bitacora (
    id                BIGSERIAL    PRIMARY KEY,
    fecha             TIMESTAMPTZ  NOT NULL DEFAULT now(),
    usuario_id        INT          REFERENCES usuarios (id),
    usuario_intentado VARCHAR(60),
    tipo              VARCHAR(40)  NOT NULL,
    detalle           JSONB        NOT NULL DEFAULT '{}'::jsonb,
    ip                VARCHAR(64)
);

CREATE INDEX bitacora_fecha_idx ON bitacora (fecha DESC);

-- ---------------------------------------------------------------------
-- Sesiones HTTP (connect-pg-simple). Persisten aunque se reinicie el backend.
-- ---------------------------------------------------------------------
CREATE TABLE sesiones (
    sid    VARCHAR      NOT NULL PRIMARY KEY,
    sess   JSON         NOT NULL,
    expire TIMESTAMP(6) NOT NULL
);

CREATE INDEX sesiones_expire_idx ON sesiones (expire);

-- =====================================================================
-- Reglas protegidas por la base de datos
-- =====================================================================

-- Tablas de solo inserción: no se permite modificar ni borrar historial.
CREATE FUNCTION siget_solo_insercion() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    RAISE EXCEPTION 'La tabla % conserva el historial: % no está permitido', TG_TABLE_NAME, TG_OP
        USING ERRCODE = 'P0001';
END;
$$;

CREATE TRIGGER movimientos_inmutables
    BEFORE UPDATE OR DELETE ON movimientos
    FOR EACH ROW EXECUTE FUNCTION siget_solo_insercion();
CREATE TRIGGER movimientos_sin_truncate
    BEFORE TRUNCATE ON movimientos
    FOR EACH STATEMENT EXECUTE FUNCTION siget_solo_insercion();

CREATE TRIGGER auditorias_inmutables
    BEFORE UPDATE OR DELETE ON auditorias
    FOR EACH ROW EXECUTE FUNCTION siget_solo_insercion();

CREATE TRIGGER bitacora_inmutable
    BEFORE UPDATE OR DELETE ON bitacora
    FOR EACH ROW EXECUTE FUNCTION siget_solo_insercion();

-- Los productos no se borran: se desactivan.
CREATE TRIGGER productos_sin_borrado
    BEFORE DELETE ON productos
    FOR EACH ROW EXECUTE FUNCTION siget_solo_insercion();

-- Un detalle de auditoría solo puede pasar de PENDIENTE a AJUSTADO,
-- sin alterar lo que se contó. Nunca se borra.
CREATE FUNCTION siget_proteger_detalle() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP = 'DELETE' THEN
        RAISE EXCEPTION 'Las diferencias de auditoría se conservan: no se pueden borrar'
            USING ERRCODE = 'P0001';
    END IF;
    IF OLD.estado <> 'PENDIENTE' OR NEW.estado <> 'AJUSTADO'
       OR NEW.auditoria_id       <> OLD.auditoria_id
       OR NEW.producto_id        <> OLD.producto_id
       OR NEW.existencia_sistema <> OLD.existencia_sistema
       OR NEW.conteo_fisico      <> OLD.conteo_fisico
       OR NEW.observacion IS DISTINCT FROM OLD.observacion THEN
        RAISE EXCEPTION 'Un conteo registrado no se modifica; solo puede ajustarse una diferencia pendiente'
            USING ERRCODE = 'P0001';
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER auditoria_detalles_protegidos
    BEFORE UPDATE OR DELETE ON auditoria_detalles
    FOR EACH ROW EXECUTE FUNCTION siget_proteger_detalle();

-- Conciliación: al confirmar la transacción, la existencia de cada producto
-- tocado debe ser exactamente la suma firmada de su historial de movimientos.
-- Así nadie puede cambiar una existencia "a mano" sin dejar un movimiento.
CREATE FUNCTION siget_conciliar_existencia() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
    v_producto   INT := NEW.id;
    v_existencia INT;
    v_historial  INT;
BEGIN
    IF TG_TABLE_NAME = 'movimientos' THEN
        v_producto := NEW.producto_id;
    END IF;

    SELECT existencia INTO v_existencia FROM productos WHERE id = v_producto;

    SELECT COALESCE(SUM(CASE WHEN tipo IN ('ENTRADA', 'AJUSTE_ENTRADA')
                             THEN cantidad ELSE -cantidad END), 0)
      INTO v_historial
      FROM movimientos
     WHERE producto_id = v_producto;

    IF v_existencia <> v_historial THEN
        RAISE EXCEPTION 'Existencia del producto % (%) no coincide con su historial de movimientos (%)',
            v_producto, v_existencia, v_historial
            USING ERRCODE = 'P0001';
    END IF;
    RETURN NULL;
END;
$$;

CREATE CONSTRAINT TRIGGER productos_conciliados
    AFTER INSERT OR UPDATE OF existencia ON productos
    DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION siget_conciliar_existencia();

CREATE CONSTRAINT TRIGGER movimientos_conciliados
    AFTER INSERT ON movimientos
    DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION siget_conciliar_existencia();

-- ---------------------------------------------------------------------
-- Vista de apoyo para verificar persistencia/conciliación desde psql.
-- ---------------------------------------------------------------------
CREATE VIEW v_existencias AS
SELECT p.codigo,
       p.nombre,
       c.nombre AS categoria,
       p.existencia,
       p.stock_minimo,
       CASE
           WHEN p.existencia = 0 THEN 'AGOTADO'
           WHEN p.existencia <= p.stock_minimo THEN 'BAJO'
           ELSE 'OK'
       END AS alerta,
       p.activo
  FROM productos p
  JOIN categorias c ON c.id = p.categoria_id
 ORDER BY p.codigo;
