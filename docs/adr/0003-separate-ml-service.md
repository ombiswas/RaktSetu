# 3. Dedicated Python FastAPI ML Service over In-Process Node.js ML

Date: 2026-11-26  
Status: Accepted

## Context
RaktSetu relies on machine learning to rank medically compatible donors by their calibrated likelihood of responding positively to an emergency dispatch notification. 
The data science tooling for calibrated response modeling (Scikit-learn, XGBoost, Pandas, Numpy, Isotonic Regression) is native and mature in Python. Running Python models in Node.js via child processes or WebAssembly (ONNX) introduces severe memory overhead, garbage collection stalls, and packaging instability.

## Decision
We chose to separate the ML inference pipeline into an independent **Python 3.11 FastAPI microservice** hosted on **Hugging Face Spaces**:
- The ML service is decoupled from database storage: it operates as a pure stateless inference worker.
- The Node.js backend builds pre-notification feature vectors and sends them via HTTPS POST to `/v1/predict/response` authenticated with a shared `X-Internal-Key`.
- Port-Adapter architecture (`ResponsePredictorPort` and `HttpResponsePredictorAdapter`) ensures the Node.js matching engine depends only on an interface.
- If the ML service times out or is unreachable, the Node.js backend automatically falls back to `geo_only` ranking without dropping the emergency request.

## Consequences
### Positive
- Hugging Face Spaces provides 2 vCPU and 16 GB RAM for free, easily handling Python ML workloads and model caching.
- Data science pipelines can be retrained, evaluated, and deployed independently of the core transactional backend.
- Node.js backend remains lightweight and responsive to HTTP traffic.

### Negative / Trade-offs
- Network hop between Render and Hugging Face Spaces (typically 120–250 ms latency). Mitigated by batch scoring (up to 50 candidates in a single HTTP request) and a 3-second timeout before graceful fallback to distance ranking.
