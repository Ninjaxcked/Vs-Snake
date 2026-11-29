# Vs Snake — Proyecto Programado #4

IC-4700 Lenguajes de Programación — Instituto Tecnológico de Costa Rica, II Semestre 2026.

Juego Snake multijugador en línea y en tiempo real.

## Estructura

```
backend/   Servidor de juego (Node.js + Express + Socket.IO)
  config/config.json   Parámetros configurables del juego
  db/supabase.sql      Tablas del historial para Supabase (PostgreSQL)
  src/                 Código fuente del servidor
frontend/  Cliente web (React + Vite)
docs/      Documentación del proyecto (protocolo.md: contrato cliente–servidor)
```

## Requisitos

- Node.js 20 o superior
- npm

## Ejecución

### Backend

```bash
cd backend
npm install
npm run dev      # desarrollo (recarga automática)
npm start        # producción
```

El servidor escucha en el puerto definido en `backend/config/config.json` (por defecto `3001`).

### Frontend

```bash
cd frontend
npm install
cp .env.example .env   # ajustar VITE_SERVER_URL si el backend está publicado
npm run dev
```

## Configuración

Todos los parámetros variables del juego (tiempo de espera de partida, movimientos por segundo,
penalización por choque, veneno, paleta de colores, etc.) se encuentran en
`backend/config/config.json`.

### Variables de entorno

Todas son opcionales para jugar en la misma computadora. **Las contraseñas nunca se suben al repositorio.**

| Variable | Dónde | Para qué |
|---|---|---|
| `PORT` | Backend | Puerto del servidor. Render lo define solo. |
| `CORS_ORIGIN` | Backend | Sitios que pueden usar el servidor, separados por comas y sin ruta (`https://usuario.github.io`). Sin ella se usa `server.corsOrigin` de `config.json`. |
| `DATABASE_URL` | Backend | Dirección de PostgreSQL. Sin ella, el historial se guarda en SQLite. |
| `DATABASE_CA` | Backend | Certificado de la base (texto PEM), para verificar también la identidad del servidor. Sin él, la conexión va cifrada, pero no se verifica. |
| `DB_PATH` | Backend | Ruta del archivo de SQLite. Solo se usa sin `DATABASE_URL`. |
| `VITE_SERVER_URL` | Frontend | URL del backend. Se fija al compilar y es pública. |
| `BASE_PATH` | Frontend | Carpeta donde se publica el sitio (`/Vs-Snake/` en GitHub Pages). Se fija al compilar. |

## Pruebas

```bash
cd backend && npm install && npm test
cd ../frontend && npm install && npm test   # usa el backend, por eso se instala primero
```

Las pruebas de PostgreSQL usan una base temporal dentro de Node (PGlite); nunca usan la base publicada.

## Publicación

```
GitHub Pages (frontend)  -->  Render (backend)  -->  Supabase (historial)
```

### 1. Supabase (base de datos)

1. Crear un proyecto en una región del este de EE. UU. Conviene una contraseña larga de solo letras y números.
2. En **SQL Editor**, pegar y ejecutar el contenido de `backend/db/supabase.sql`.
3. En **Connect**, copiar la dirección de **Session pooler** (puerto `5432`) y poner en ella la contraseña.
   La conexión directa no sirve, porque usa IPv6 y Render no tiene salida por IPv6.

### 2. Render (backend)

1. En **New > Blueprint**, elegir este repositorio y la rama. Render lee `render.yaml`.
2. Escribir `DATABASE_URL` (la dirección del paso anterior) y `CORS_ORIGIN`
   (`https://ninjaxcked.github.io`, sin `/Vs-Snake`).
3. Al terminar, `/api/health` debe responder `{"status":"ok"}` y `/api/ranking`, un arreglo (`[]` si no
   hay partidas). Los registros de Render deben decir `Historial guardado en PostgreSQL (conexión correcta)`.

En el plan gratis, el servidor se apaga tras unos 15 minutos sin uso y tarda cerca de un minuto en volver.
Cada publicación o reinicio corta las partidas en curso, porque están en memoria; el historial no se pierde.

### 3. GitHub Pages (frontend)

1. En **Settings > Pages**, elegir **GitHub Actions** como fuente.
2. En **Settings > Secrets and variables > Actions > Variables**, crear `VITE_SERVER_URL` con la URL de Render.
3. Con cada cambio en `main`, `.github/workflows/deploy-pages.yml` pasa las pruebas y publica el sitio en
   <https://ninjaxcked.github.io/Vs-Snake/>. Si una prueba falla, no publica el frontend.

Si cambia `VITE_SERVER_URL`, hay que volver a publicar desde **Actions > Run workflow**. Render se publica por
separado: no espera a estas pruebas.

## Flujo de trabajo (Gitflow)

- `main`: solo contiene trabajo terminado y probado (entregas). Nunca se hace commit directo en ella.
- `dev`: rama de integración. Todo el desarrollo parte de aquí.
- `feature/<nombre>`: una rama por funcionalidad, creada desde `dev` y fusionada de vuelta en `dev`.

Pasos para una funcionalidad:

```bash
git checkout dev
git pull
git checkout -b feature/<nombre>
# ... commits ...
git push -u origin feature/<nombre>
# Pull Request feature/<nombre> -> dev
```

Cuando `dev` tiene una versión terminada y probada, se fusiona en `main` (Pull Request `dev -> main`).
