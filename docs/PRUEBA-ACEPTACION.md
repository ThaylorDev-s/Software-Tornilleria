# Prueba empresarial de aceptación (Guía 11, sección 8)

Para presentar esta prueba en vivo durante la sustentación hacen falta dos ventanas:

- Una con el **administrador** (`admin`), por ejemplo en el computador.
- Otra con el **operador** (`operador`), por ejemplo en el celular o en una ventana de incógnito.

La misma prueba está automatizada contra PostgreSQL real en `backend/test/aceptacion.test.js`.

## Inventario inicial

Al ejecutar `sembrar.js`, cada referencia queda cargada con un movimiento de ENTRADA con la justificación "Inventario inicial entregado por el propietario".

| Código | Producto | Cantidad |
|---|---|---|
| TOR-001 | Tornillo hexagonal M6 × 20 | 100 |
| TUE-001 | Tuerca hexagonal M6 | 200 |
| ARA-001 | Arandela plana M6 | 150 |
| PER-001 | Perno M8 × 40 | 80 |
| REM-001 | Remache de aluminio | 250 |

## Pasos

| # | Acción | Dónde (en SIGET) | Resultado esperado |
|---|---|---|---|
| 1 | Entrada de 50 TOR-001 | Movimientos → Registrar (operador) | 100 → 150 |
| 2 | Salida de 30 TOR-001 | Movimientos → Registrar | 150 → 120 |
| 3 | Salida de 25 TUE-001 | Movimientos → Registrar | 200 → 175 |
| 4 | Entrada de 40 PER-001 | Movimientos → Registrar | 80 → 120 |
| 5 | Salida de 100 REM-001 | Movimientos → Registrar | 250 → 150 |
| 6 | Salida de 500 ARA-001 | Movimientos → Registrar | **Rechazada:** "Existencias insuficientes de ARA-001: disponibles 150, solicitadas 500". La existencia sigue en 150 y el rechazo queda en la Bitácora. |
| 7 | Consultar historial | Movimientos → Historial, o Inventario → TOR-001 | Cada movimiento muestra existencia anterior, existencia resultante, responsable, fecha y justificación |
| 8 | Conteo físico de 118 TOR-001 | Auditoría → Registrar conteo (operador) | Sistema 120, conteo 118 |
| 9 | Registro de la diferencia | Auditoría → Diferencias | Diferencia **−2** en estado "Pendiente de ajuste". **TOR-001 sigue en 120** (el conteo no toca el inventario). |
| 10 | Ajuste por el operador | Auditoría → botón "Ajustar" (sesión del operador) | **Rechazado:** "Acción reservada al rol ADMINISTRADOR" (HTTP 403), registrado en la Bitácora como "Acceso denegado por rol" |
| 11 | Ajuste por el administrador | Auditoría → "Ajustar" + justificación | Movimiento AJUSTE_SALIDA de 2, de 120 a 118. La diferencia pasa a "Ajustado" y conserva quién, cuándo y por qué. |
| 12 | Reinicio de los servicios | VM: `sudo systemctl restart siget nginx postgresql` (o `sudo reboot`) | Los servicios vuelven a `active (running)` solos |
| 13 | Verificar persistencia | Recargar SIGET | Mismas existencias (TOR-001 = 118), mismo historial y mismas diferencias |
| 14 | Acceso móvil | En el PC, botón **▣ Celular** → escanear el QR con el celular (misma red Wi-Fi) | Inicio de sesión, búsqueda, existencias, historial y cierre de sesión |
| 15 | Verificar Nginx y backend | VM: `sudo bash /opt/siget/deploy/scripts/diagnostico.sh` | `nginx -t` correcto, los dos servicios activos, puertos 80/443 públicos y 3000/5432 solo locales |
| 16 | Respaldo recuperable | VM: `sudo /opt/siget/deploy/scripts/respaldo.sh` y luego `restaurar.sh` | "Restauración de prueba OK" con los mismos conteos que producción |

## Resultados esperados antes del ajuste (paso 9)

| Producto | Cantidad |
|---|---|
| TOR-001 | 120 |
| TUE-001 | 175 |
| ARA-001 | 150 |
| PER-001 | 120 |
| REM-001 | 150 |

Para comprobarlo directamente en la base de datos:

```bash
sudo -u postgres psql -d siget -c "SELECT codigo, existencia FROM productos WHERE codigo IN ('TOR-001','TUE-001','ARA-001','PER-001','REM-001') ORDER BY codigo;"
sudo -u postgres psql -d siget -c "SELECT id, tipo, cantidad, existencia_anterior, existencia_resultante, justificacion FROM movimientos WHERE producto_id = (SELECT id FROM productos WHERE codigo='TOR-001') ORDER BY id;"
sudo -u postgres psql -d siget -c "SELECT * FROM auditoria_detalles;"
```

## Qué protege cada regla

| Regla | Aplicación (backend) | Base de datos |
|---|---|---|
| Sin cantidades cero o negativas | Validación `cantidad ≥ 1` (HTTP 422) | `CHECK (cantidad > 0)` |
| Sin salidas mayores a la existencia | Transacción con `SELECT … FOR UPDATE` (HTTP 409) | `CHECK (existencia >= 0)` |
| Existencia anterior y resultante correctas | Se calculan dentro de la transacción | `CHECK movimiento_aritmetica` |
| La existencia solo cambia con un movimiento | Solo el servicio de inventario la modifica | Disparador diferido `productos_conciliados` |
| El historial no se modifica | No existen rutas de edición ni de borrado | Disparadores `movimientos_inmutables` |
| Las diferencias de auditoría se conservan | No existen rutas de borrado | Disparador `auditoria_detalles_protegidos` |
| Código de referencia único | Normalización a mayúsculas | `UNIQUE (codigo)` |
| Solo el administrador ajusta | Middleware `requiereRol` (HTTP 403) y registro en la bitácora | — |
