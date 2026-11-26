# RaktSetu Production Deployment Runbook (100% Free Tier)

This runbook provides step-by-step instructions for deploying RaktSetu across production-ready free tiers with **zero committed secrets**, strict layer separation, and automated CI/CD gating.

---

## Architecture Overview (Free Tier Topology)

| Component | Platform | Free Tier Specifications | Role |
| :--- | :--- | :--- | :--- |
| **Client (Frontend)** | [Vercel](https://vercel.com) | Hobby Tier: 100 GB bandwidth, unlimited deployments | React 18 SPA, Edge CDN, rewrites to Render backend |
| **Server (API)** | [Render](https://render.com) | Free Web Service: 512 MB RAM, Docker runtime, 750 free hrs/mo | Express API, background workflow scheduler, Mongoose |
| **ML Service** | [Hugging Face Spaces](https://huggingface.co/spaces) | Docker Space: 2 vCPU, 16 GB RAM, port 7860, zero cost | FastAPI inference, calibrated response probability model |
| **Database** | [MongoDB Atlas](https://www.mongodb.com/atlas) | M0 Sandbox: 512 MB storage, shared RAM, replica set | Document storage, 2dsphere indexes, compound queries |
| **Error Monitoring** | [Sentry](https://sentry.io) | Developer Plan: 10,000 errors/month, performance tracing | Client & server error reporting behind env flags |
| **Transactional Email** | [Brevo](https://www.brevo.com) | Free Plan: 300 emails/day | Transfusion dispatch notifications and alerts |
| **Routing / Isochrones** | [OpenRouteService](https://openrouteservice.org) | Free Token: 2,000 directions requests/day | Driving distance and travel duration estimation |

---

## Deployment Checklist (Quick Navigation)

- [ ] **Phase 1: MongoDB Atlas M0 Cluster Setup**
- [ ] **Phase 2: Hugging Face Docker Space Setup (ML Microservice)**
- [ ] **Phase 3: Render Web Service Setup (Node.js/Express Backend)**
- [ ] **Phase 4: Vercel Deployment (React Frontend SPA)**
- [ ] **Phase 5: Sentry Integration (Client & Server)**
- [ ] **Phase 6: Database Seeding & Verification (Dehradun Demo Data)**
- [ ] **Phase 7: Secret Rotation & Rollback Readiness**

---

## Step-by-Step Deployment Runbook

### Phase 1: MongoDB Atlas M0 Cluster Setup

1. Sign in to [MongoDB Atlas](https://cloud.mongodb.com).
2. Create a new project named `RaktSetu-Prod`.
3. Create a cluster:
   - Select **M0 (Free)** tier.
   - Provider: **AWS**, Region: **eu-central-1 (Frankfurt)** or **us-east-1 (N. Virginia)** (choose a region geographically close to your Render region).
   - Cluster Name: `raktsetu-cluster`.
4. Setup Database Access:
   - Navigate to **Security > Database Access > Add New Database User**.
   - Authentication Method: **Password**.
   - Username: `raktsetu_app_user`.
   - Password: Click **Autogenerate Secure Password** (save securely in a password manager).
   - User Privileges: `Read and write to any database`.
5. Setup Network Access:
   - Navigate to **Security > Network Access > Add IP Address**.
   - Add `0.0.0.0/0` (Allow Access from Anywhere) since Render free web services use dynamic outbound IP addresses.
   - Description: `Render Dynamic Web Service Access`.
6. Retrieve Connection String:
   - Click **Connect > Drivers > Node.js**.
   - Copy connection URI:
     ```
     mongodb+srv://raktsetu_app_user:<PASSWORD>@raktsetu-cluster.xxxx.mongodb.net/raktsetu?retryWrites=true&w=majority&appName=raktsetu-cluster
     ```

---

### Phase 2: Hugging Face Spaces Setup (ML Microservice)

1. Sign in to [Hugging Face](https://huggingface.co).
2. Navigate to **New Space** (`https://huggingface.co/new-space`).
   - Space Name: `raktsetu-ml-service`.
   - License: `mit` or `apache-2.0`.
   - Space SDK: **Docker** (Blank).
   - Space Hardware: **CPU Basic · 2 vCPU · 16 GB RAM · Free**.
   - Visibility: **Public** (or **Private**).
3. Push the `ml-service` code to the Space repository:
   ```bash
   # Clone the newly created Hugging Face Space
   git clone https://huggingface.co/spaces/<YOUR_HF_USERNAME>/raktsetu-ml-service hf-ml-space
   cd hf-ml-space

   # Copy ml-service contents into the space
   cp -r /path/to/RaktSetu/ml-service/* .

   # Commit and push
   git add .
   git commit -m "feat(ml): deploy calibrated blood donor response service"
   git push origin main
   ```
4. Configure Secrets in Space:
   - In your Space, navigate to **Settings > Variables and secrets > New secret**.
   - Name: `INTERNAL_API_KEY`.
   - Value: Generate a 32+ character random hexadecimal token (e.g., using `openssl rand -hex 24`).
5. Verify Space Deployment:
   - Wait 1-2 minutes for the container to build and reach `Running` status.
   - Test health check endpoint:
     ```bash
     curl -i https://<YOUR_HF_USERNAME>-raktsetu-ml-service.hf.space/health
     # Expected: {"status":"ok","model_loaded":true,"model_version":"v1.0.0"}
     ```

---

### Phase 3: Render Web Service Setup (Express Backend)

1. Sign in to [Render](https://render.com).
2. Navigate to **New + > Blueprint** (or **Web Service**):
   - Connect your GitHub repository: `https://github.com/<YOUR_USER>/RaktSetu`.
   - Select **Use Blueprint** to let Render automatically parse `render.yaml`.
3. Alternatively, create a **Web Service** manually:
   - Name: `raktsetu-server`.
   - Region: `Oregon (US West)` or `Frankfurt (EU Central)`.
   - Branch: `main`.
   - Root Directory: `server`.
   - Runtime: `Docker`.
   - DockerfilePath: `./Dockerfile`.
   - Docker Context: `./`.
   - Instance Type: **Free** (0.5 CPU, 512 MB RAM).
   - Health Check Path: `/health`.
4. Set Environment Variables in Render Dashboard:
   - `NODE_ENV`: `production`
   - `PORT`: `5000`
   - `MONGO_URI`: `mongodb+srv://raktsetu_app_user:<PASSWORD>@raktsetu-cluster.xxxx.mongodb.net/raktsetu?retryWrites=true&w=majority`
   - `CORS_ORIGIN`: `https://raktsetu.vercel.app` (your Vercel frontend URL)
   - `JWT_SECRET`: Click "Generate" in Render or supply a 64-char string.
   - `JWT_EXPIRES_IN`: `15m`
   - `REFRESH_TOKEN_EXPIRES_IN_DAYS`: `7`
   - `PASSWORD_RESET_EXPIRES_IN_HOURS`: `1`
   - `LOG_LEVEL`: `info`
   - `ML_SERVICE_URL`: `https://<YOUR_HF_USERNAME>-raktsetu-ml-service.hf.space`
   - `ML_SERVICE_API_KEY`: Matching value from Phase 2 `INTERNAL_API_KEY`.
   - `BREVO_API_KEY`: *(Optional)* Your Brevo free API key.
   - `EMAIL_FROM`: `noreply@raktsetu.org`
   - `APP_URL`: `https://raktsetu.vercel.app`
   - `SENTRY_DSN`: *(Optional)* From Phase 5.
5. Deploy and Verify:
   - Click **Create Web Service**.
   - Check build logs: verify that npm ci and tsc succeed, and on boot the logs state:
     ```
     [info] Connecting to MongoDB...
     [info] Connected to MongoDB.
     [info] Ensuring database indexes...
     [info] Database indexes synchronized.
     [info] RaktSetu Server running on port 5000
     ```
   - Verify health:
     ```bash
     curl -i https://raktsetu-server.onrender.com/health
     # Expected: {"status":"ok","timestamp":"..."}
     ```

---

### Phase 4: Vercel Deployment (React Frontend SPA)

1. Sign in to [Vercel](https://vercel.com).
2. Click **Add New... > Project** and import your `RaktSetu` repository.
3. Configure Project Settings:
   - Framework Preset: **Vite**.
   - Root Directory: Click `Edit` and select `client`.
   - Build Command: `npm run build`.
   - Output Directory: `dist`.
   - Install Command: `npm ci`.
4. Environment Variables in Vercel:
   - `VITE_API_URL`: `https://raktsetu-server.onrender.com/api`
   - `VITE_SENTRY_DSN`: *(Optional)* From Phase 5.
5. Rewrites and Routing:
   - The repository already includes `client/vercel.json`, which automatically routes all `/api/(.*)` requests directly to your Render backend to prevent cross-origin issues with cookies, and falls back all page requests to `index.html`.
   - Edit `client/vercel.json` if your Render service URL differs from `https://raktsetu-server.onrender.com/api/$1`.
6. Deploy:
   - Click **Deploy**.
   - Verify that the build succeeds and open `https://raktsetu.vercel.app`.

---

### Phase 5: Sentry Integration (Client & Server)

1. Sign in to [Sentry](https://sentry.io) (Free Developer Plan).
2. Create Project 1 (Server):
   - Platform: **Node.js > Express**.
   - Name: `raktsetu-server`.
   - Copy the generated DSN.
   - Paste into Render environment variables as `SENTRY_DSN`.
3. Create Project 2 (Client):
   - Platform: **React**.
   - Name: `raktsetu-client`.
   - Copy the generated DSN.
   - Paste into Vercel environment variables as `VITE_SENTRY_DSN`.
4. Trigger redeployment on Render and Vercel. Both server and client will automatically initialize error tracing.

---

### Phase 6: Database Seeding & Verification (Dehradun Demo Data)

Once the MongoDB Atlas cluster and Render server are operational, run the idempotent seed script from your local machine targeting the production cluster:

```bash
# Export the production MongoDB Atlas URI locally
export MONGO_URI="mongodb+srv://raktsetu_app_user:<PASSWORD>@raktsetu-cluster.xxxx.mongodb.net/raktsetu?retryWrites=true&w=majority"

# Run the seed script from repo root (or inside server directory)
./scripts/seed
# Alternatively on Windows:
# .\scripts\seed.cmd
# Or via npm:
# npm --prefix server run seed
```

**What the seed script creates:**
- **1 Admin user**: `admin@raktsetu.org` (Password: `Admin@RaktSetu2026!`)
- **4 Sample verified hospitals**:
  1. *Doon Government Medical College & Hospital* (`[78.0322, 30.3165]`, Patel Nagar, Dehradun)
  2. *Max Super Speciality Hospital Dehradun* (`[78.0754, 30.3666]`, Mussoorie Diversion Rd)
  3. *AIIMS Rishikesh Transfusion Medicine* (`[78.2878, 30.0768]`, Rishikesh)
  4. *Shri Mahant Indiresh Hospital* (`[78.0264, 30.3142]`, Dehradun)
  (All hospital accounts use demo password: `DemoPassword@2026`)
- **250 Demo donors**: Spread realistically across Dehradun sectors (Clock Tower, Rajpur Road, Prem Nagar, Clement Town, Raipur) with valid blood groups, donation history, and contact numbers.
- **Strict Idempotency**: Safe to run repeatedly; uses upserts based on unique email addresses without creating duplicates.

---

## Complete Environment Variables Directory

### Server Environment Variables (`server/`)

| Variable | Required | Default Value | Description | Classification |
| :--- | :--- | :--- | :--- | :--- |
| `NODE_ENV` | Yes | `production` | Node environment runtime flag (`production`, `development`, `test`) | Config |
| `PORT` | Yes | `5000` | Port on which Express server listens | Config |
| `MONGO_URI` | Yes | - | MongoDB Atlas connection string with replica set parameters | **Secret** |
| `CORS_ORIGIN` | Yes | `http://localhost:5173` | Allowed origins for cross-origin requests (e.g. `https://raktsetu.vercel.app`) | Config |
| `JWT_SECRET` | Yes | - | Cryptographic secret for signing access tokens (min 16 chars, recommend 64+) | **Secret** |
| `JWT_EXPIRES_IN` | No | `15m` | Lifetime of short-lived JWT access token | Config |
| `REFRESH_TOKEN_EXPIRES_IN_DAYS` | No | `7` | Lifetime of rotated refresh tokens | Config |
| `PASSWORD_RESET_EXPIRES_IN_HOURS` | No | `1` | Expiration window for password reset tokens | Config |
| `LOG_LEVEL` | No | `info` | Pino logging level (`fatal`, `error`, `warn`, `info`, `debug`, `trace`) | Config |
| `RATE_LIMIT_WINDOW_MS` | No | `60000` | Global rate limiting time window in milliseconds (1 min) | Config |
| `RATE_LIMIT_MAX` | No | `100` | Maximum requests permitted per IP per rate limit window | Config |
| `BODY_LIMIT` | No | `100kb` | Maximum size limit for incoming request JSON payloads | Config |
| `ML_SERVICE_URL` | Yes | `http://localhost:7860` | Full URL to the deployed Hugging Face Space ML microservice | Config |
| `ML_SERVICE_API_KEY` | Yes | - | Shared internal token sent in `X-Internal-Key` header | **Secret** |
| `MATCHING_STRATEGY` | No | `hybrid` | Donor ranking strategy (`hybrid`, `geo_only`, `ml_only`, `proximity_baseline`) | Config |
| `BREVO_API_KEY` | No | - | API key for Brevo transactional email delivery | **Secret** |
| `EMAIL_FROM` | No | `noreply@raktsetu.org` | From email address for transactional dispatches | Config |
| `APP_URL` | No | `http://localhost:5173` | Public base URL of the client app for email links | Config |
| `VAPID_PUBLIC_KEY` | No | - | VAPID public key for Web Push notifications | Public |
| `VAPID_PRIVATE_KEY` | No | - | VAPID private key for Web Push notifications | **Secret** |
| `VAPID_SUBJECT` | No | `mailto:admin@raktsetu.org` | VAPID subject contact address | Config |
| `SENTRY_DSN` | No | - | Sentry project DSN for server-side error monitoring | Config |

### Client Environment Variables (`client/`)

| Variable | Required | Default Value | Description | Classification |
| :--- | :--- | :--- | :--- | :--- |
| `VITE_API_URL` | No | `/api` | Base API URL (defaults to relative `/api` via Vercel rewrites) | Public |
| `VITE_SENTRY_DSN` | No | - | Sentry project DSN for browser error and performance monitoring | Public |

### ML Microservice Environment Variables (`ml-service/`)

| Variable | Required | Default Value | Description | Classification |
| :--- | :--- | :--- | :--- | :--- |
| `INTERNAL_API_KEY` | Yes | `raktsetu-dev-internal-key-secure` | Internal key checked against `X-Internal-Key` header | **Secret** |
| `PORT` | No | `7860` | Service listening port (required by Hugging Face Spaces) | Config |
| `HOST` | No | `0.0.0.0` | Binding host address | Config |

---

## Secret Rotation Runbook

### 1. Rotating `JWT_SECRET`
- **Impact**: All logged-in sessions will be invalidated; users will be required to log in again once their refresh token attempt fails.
- **Procedure**:
  1. Generate a new secret:
     ```bash
     openssl rand -base64 48
     ```
  2. Open **Render Dashboard > raktsetu-server > Environment**.
  3. Update `JWT_SECRET` to the new value.
  4. Click **Save Changes**. Render will automatically restart the service.

### 2. Rotating MongoDB Atlas Database Credentials
- **Impact**: Zero downtime when using an overlapping dual-user procedure.
- **Procedure**:
  1. In MongoDB Atlas, go to **Security > Database Access > Add New Database User**.
  2. Create user `raktsetu_app_user_v2` with a new strong password.
  3. In Render Dashboard, update `MONGO_URI` to use the new credentials:
     ```
     mongodb+srv://raktsetu_app_user_v2:<NEW_PASSWORD>@raktsetu-cluster.xxxx.mongodb.net/raktsetu?retryWrites=true&w=majority
     ```
  4. Save changes and wait for Render to redeploy and pass `/health`.
  5. In MongoDB Atlas, delete the old `raktsetu_app_user`.

### 3. Rotating ML Service `INTERNAL_API_KEY`
- **Procedure**:
  1. Generate a new 32-byte secret:
     ```bash
     openssl rand -hex 24
     ```
  2. In Hugging Face Spaces, update the secret `INTERNAL_API_KEY`. The space will reboot.
  3. In Render Dashboard, update `ML_SERVICE_API_KEY` to the matching value.
  4. Render reboots; test `/v1/models` from server logs to confirm sync.

---

## Rollback Procedures

### 1. Rolling Back Render Server Deployment
1. Navigate to **Render Dashboard > raktsetu-server > Deploys**.
2. Locate the previous successful deploy in the list.
3. Click the `...` menu next to the desired deploy and select **Rollback to this deploy**.
4. The previous Docker image will be restored immediately (takes ~30 seconds).

### 2. Rolling Back Vercel Frontend Deployment
1. Navigate to **Vercel Dashboard > raktsetu > Deployments**.
2. Locate the previous stable deployment.
3. Click `...` next to the deployment and click **Assign to Production**.
4. Instant instantaneous rollback takes effect across the global Edge CDN (<5 seconds).

### 3. Database State Recovery
- Mongoose indexes are schema-managed and idempotent: rolling back code version automatically respects older schema constraints.
- To take an ad-hoc backup before a major migration or deploy:
  ```bash
  mongodump --uri="mongodb+srv://raktsetu_app_user:<PASSWORD>@raktsetu-cluster.xxxx.mongodb.net/raktsetu" --out=./backup-$(date +%F)
  ```
- To restore:
  ```bash
  mongorestore --uri="mongodb+srv://raktsetu_app_user:<PASSWORD>@raktsetu-cluster.xxxx.mongodb.net/raktsetu" --drop ./backup-XXXX/raktsetu
  ```

---

## Verification Commands & Acceptance Criteria

Run these commands to verify the health of all live services:

```bash
# 1. Verify Render Server Health
curl -sS https://raktsetu-server.onrender.com/health | jq .
# Expected: { "status": "ok", "timestamp": "..." }

# 2. Verify MongoDB Readiness
curl -sS https://raktsetu-server.onrender.com/ready | jq .
# Expected: { "status": "ready", "mongo": "connected" }

# 3. Verify ML Service Status
curl -sS https://<YOUR_HF_USERNAME>-raktsetu-ml-service.hf.space/health | jq .
# Expected: { "status": "ok", "model_loaded": true, "model_version": "v1.0.0" }

# 4. Verify Frontend Routing & Assets
curl -sI https://raktsetu.vercel.app/
# Expected: HTTP/2 200 OK
```
