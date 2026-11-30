# InvenTrack

Sistema de gestión de inventarios para pymes con sucursales. Trabajo del curso **Arquitectura de Aplicaciones Web** (UPC, 2026-20), Grupo 6.

> **Idea central:** cada venta, compra y traslado actualiza el stock de cada sucursal y deja un registro en el kárdex.

## Demo en línea

- **Aplicación:** https://inventrack-api-v6z0.onrender.com/app/index.html
- **Página de pruebas de la API:** https://inventrack-api-v6z0.onrender.com/
- **Usuario de prueba:** `admin@inventrack.pe` · contraseña `ClaveSegura2026*`

El servicio está en el plan gratis de Render: se duerme con la inactividad y la primera carga puede tardar cerca de 1 minuto.

## Estado del proyecto

Terminado: backend, frontend, seguridad con token y despliegue.

| HU | Historia de usuario | Responsable |
|---|---|---|
| HU01 | Registrar venta | Aldighieri Farid Chuquisengo Gomez |
| HU02 | Reponer mercadería (compra y recepción) | Angelo Jeferson Sanchez Montalvo |
| HU03 | Trasladar mercadería entre sucursales | Juan David Porras Aliano |
| HU04 | Inventario y alertas de stock bajo | Freddy Mauricio Galindo Rivadeneyra |
| HU05 | Kárdex y reporte de ventas | Fiorella Naomi Rondinel Mendivel |

## Tecnologías

- **Backend:** Spring Boot 4.1.1, Java 25, Maven, Spring Data JPA, PostgreSQL.
- **Seguridad:** Spring Security con JWT (HS256) y contraseñas con BCrypt. El token dura 2 horas.
- **Frontend:** HTML, CSS y JavaScript con módulos ES, sin compilación. Se sirve desde el mismo backend en `/app/`.
- **Despliegue:** Docker en Render.

## Frontend

Entrada: `/app/index.html`. Inicia sesión con `/auth/login` y envía el token en cada llamada.

| Pantalla | Ruta | HU |
|---|---|---|
| Ventas | `#ventas` | HU01 |
| Compras | `#compras` | HU02 |
| Traslados | `#traslados` | HU03 |
| Inventario | `#inventario` | HU04 |
| Kárdex y reportes | `#kardex` | HU05 |

Código en `inventrack/src/main/resources/static/app/` (`js/views/` tiene una pantalla por historia). El selector de sucursal está arriba y recuerda la última elegida.

## API

Todos los endpoints, salvo `POST /auth/login`, exigen el header `Authorization: Bearer <token>`. En total hay 64 endpoints.

**Login:** `POST /auth/login` con `{"correo": "...", "contrasena": "..."}` devuelve el token.

| HU | Endpoints principales |
|---|---|
| HU01 Venta | `GET /cliente/listar` · `GET /metodo-pago/listar` · `GET /inventario/listar?idSucursal=` · `POST /venta/registrar` · `PUT /venta/anular?idVenta=` |
| HU02 Compra | `GET /proveedor/listar` · `GET /producto-proveedor/listar` · `GET /orden-compra/listar?idSucursal=&estado=` · `POST /orden-compra/registrar` · `PUT /orden-compra/recibir?idCompra=` |
| HU03 Traslado | `GET /sucursal/listar` · `GET /inventario/listar` · `POST /traslado/registrar` · `PUT /traslado/enviar?idTraslado=` · `PUT /traslado/recibir?idTraslado=` · `GET /traslado/listar?idSucursal=&estado=` |
| HU04 Inventario | `GET /inventario/listar` · `GET /inventario/buscar?idSucursal=&idProducto=` · `GET /reporte/stock-bajo?idSucursal=` · `PUT /inventario/actualizar-ubicacion` |
| HU05 Kárdex | `GET /movimiento/listar?idSucursal=&desde=&hasta=` · `GET /movimiento/kardex?idProducto=&idSucursal=` · `GET /reporte/ventas?desde=&hasta=` |

Además hay CRUD de apoyo para sucursal, usuario, categoría, marca, producto, proveedor, producto-proveedor, cliente y método de pago. La colección de Postman con todas las pruebas está en `docs/InvenTrack_API_por_HU.postman_collection.json`.

### Reglas de negocio principales

- **Venta:** baja el stock de la sucursal y deja una Salida en el kárdex. Anularla devuelve el stock.
- **Compra:** nace Pendiente y no mueve stock. Al recibirla sube el stock y deja una Entrada. No se puede recibir dos veces.
- **Traslado:** Pendiente → Enviado → Recibido. Enviar descuenta en el origen y deja una Salida; recibir suma en el destino (crea el registro de inventario si no existe) y deja una Entrada. El origen y el destino deben ser distintos y el stock debe alcanzar.
- **Alertas:** un producto aparece en "por reponer" cuando su cantidad llega al stock mínimo o menos.

Los errores se devuelven en JSON con `mensaje`: 400 (datos inválidos o stock insuficiente), 404 (no existe), 409 (conflicto de estado).

## Base de datos

PostgreSQL con 17 tablas y 29 relaciones, con al menos 10 registros de prueba por tabla.

- **Script:** `db/inventrack.sql`
- **Diagrama general:** `db/DIAGRAMA_BD.png`
- **Diagramas por módulo:** `docs/diagramas/`
- **Diccionario de datos:** `docs/Diccionario_de_datos_InvenTrack.docx` (copia en PDF)

## Ejecutar en tu computadora

Necesitas Java 25 y PostgreSQL con una base vacía llamada `inventrack`.

```powershell
cd inventrack
$env:DB_URL="jdbc:postgresql://localhost:5432/inventrack"
$env:DB_USER="postgres"
$env:DB_PASSWORD="TU_CLAVE"
$env:DB_INIT="true"
$env:DB_INIT_SCRIPT="..\db\inventrack.sql"
.\mvnw spring-boot:run
```

Luego abre `http://localhost:8080/app/index.html`. `DB_INIT=true` carga las tablas y los datos solo si la base está vacía.

### Variables de entorno

| Variable | Para qué sirve | Por defecto |
|---|---|---|
| `DB_URL` | Dirección JDBC de la base | `jdbc:postgresql://localhost:5432/inventrack` |
| `DB_USER` | Usuario de la base | `postgres` |
| `DB_PASSWORD` | Contraseña de la base | (obligatoria) |
| `DB_INIT` | `true` carga el script si la base está vacía | `false` |
| `DB_INIT_SCRIPT` | Ruta del script SQL | `db/inventrack.sql` |
| `DB_RESET` | `true` borra y vuelve a cargar la base (con `DB_INIT`) | `false` |
| `JWT_SECRET` | Clave del token, 32 caracteres o más | clave de desarrollo |
| `JWT_EXPIRACION_HORAS` | Duración del token | `2` |
| `PORT` | Puerto del servidor | `8080` |

En producción hay que definir un `JWT_SECRET` propio.

## Pruebas

```powershell
cd inventrack
.\mvnw test
```

Las pruebas de integración usan H2 en memoria, así que no necesitan PostgreSQL. Cubren la seguridad con token (`SeguridadJwtApiTest`) y el inventario (`Hu04InventarioApiTest`).

## Despliegue

El `Dockerfile` de la raíz compila y empaqueta la aplicación. En Render se usa un servicio web con Docker y una base PostgreSQL, con las variables de la tabla anterior (`DB_URL` con el formato `jdbc:postgresql://host:5432/base`). Se despliega solo con cada cambio en `main`.

La base gratis de Render **vence a los 30 días** (la actual el 30 de diciembre de 2026). Para renovarla hay que crear una base nueva, actualizar `DB_URL`, `DB_USER` y `DB_PASSWORD` y dejar `DB_INIT=true` para que cargue los datos.

## Documentación

Todo en `docs/`:

- `HU_InvenTrack_Core_Completo.docx`: descripción de las historias de usuario.
- `REQUEST_HU0x_*.docx`: pruebas de cada endpoint con capturas de Postman.
- `InvenTrack_API_por_HU.postman_collection.json`: colección de Postman por historia.
- `diagramas/`: diagrama general y uno por módulo.
- `Diccionario_de_datos_InvenTrack.docx` y `.pdf`: descripción de las 17 tablas.

## Estructura del repositorio

```
db/                 script SQL y diagrama general
docs/               documentos, diagramas y colección de Postman
inventrack/         proyecto Spring Boot
  src/main/java/    controller, service, repository, entity, dto, exception, config
  src/main/resources/static/        página de pruebas de la API
  src/main/resources/static/app/    frontend (una pantalla por historia)
Dockerfile          imagen para el despliegue
```

## Limitaciones conocidas

- Los roles (Administrador, Vendedor, Almacen) se guardan y se muestran, pero **no restringen permisos**: cualquier usuario con sesión puede usar todas las pantallas.
- Las compras no se pueden anular: el modelo de datos solo admite los estados Pendiente y Recibida.
