# Aurelia Hotel & Restaurant QR POS — Local Setup Guide

## 1. PostgreSQL Database Setup
```bash
createdb aurelia_pos
psql -d aurelia_pos -f deliverables/postgres/schema.sql
psql -d aurelia_pos -f deliverables/postgres/data.sql
```

## 2. Java 17+ / Spring Boot 3.x Backend Setup
Set environment variables before starting Maven:
```bash
export PG_HOST=localhost
export PG_PORT=5432
export PG_DATABASE=aurelia_pos
export PG_USER=postgres
export PG_PASSWORD="your-postgres-password"
export JWT_SECRET="replace-with-32-byte-random-secret-key"
export FRONTEND_ORIGIN="http://localhost:3000"

cd deliverables/spring-boot
mvn spring-boot:run
```
Swagger / OpenAPI documentation is available at `http://localhost:8080/swagger-ui.html`.

## 3. React.js (Vite + Tailwind CSS) & Live Runtime
In AI Studio, the application runs directly against the provisioned Cloud SQL PostgreSQL database via `server.ts` (Express + WebSockets + Drizzle ORM + Firebase Admin) on port `3000`:
```bash
npm install
npm run dev
```

### Default Staff Station Accounts
- **Admin:** `admin@aurelia.hotel`
- **Kitchen (KDS):** `chef@aurelia.hotel`
- **Waiter / Room Service:** `waiter@aurelia.hotel`
- **Cashier / Front Desk:** `cashier@aurelia.hotel`

On first launch (when `STAFF_DEFAULT_PASSCODE` is unset), open any Staff Station to initialize your workspace staff passcode securely (hashed with `scrypt`) or sign in directly with Google Sign-In.
