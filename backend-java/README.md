# RyxenAI Java API gateway

This local gateway owns the frontend API boundary and forwards session-protected `/api/chat` and limited `/api/guest/chat` requests to the FastAPI AI engine. It uses only the JDK so it can run in environments without Maven. Production uses Netlify Functions.

Run from the repository root:

```powershell
New-Item -ItemType Directory -Force .runtime\java | Out-Null
javac -d .runtime\java backend-java\src\main\java\com\ultron\BackendGateway.java
java -cp .runtime\java com.ultron.BackendGateway
```

See the [root README](../README.md) for guest allowance environment variables, local history scope and deployment details.
