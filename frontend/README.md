# MediCore HMS — Frontend

Plain HTML / CSS / JavaScript (no build step). Open `login.html`, or serve the folder:

    python3 -m http.server 5500      # then visit http://localhost:5500/login.html

Point it at the backend in `js/config.js` (`API_URL`, default `http://localhost:8000/api`), or change it at run time with
**Change** at the bottom of the sign-in card. Add the frontend's origin to `CORS_ALLOWED_ORIGINS` in the backend `.env`.

```
login.html                 sign in + request an account (js/pages/login.js, css/pages/login.css)
dashboard.html … settings.html   the ten application pages
css/shared.css             design tokens (light/dark/high-contrast), sidebar, components, toasts, modal
css/pages/<page>.css       page-specific styles
js/config.js               API URL
js/api.js                  fetch wrapper: bearer token, {success,data} unwrapping, ApiError, 401 → sign-in
js/shared.js               sign-in guard, theme/accent engine, permission-aware sidebar, toasts, modal builder, form helpers
js/pages/<page>.js         page logic
```

Every page loads, in this order: `config.js`, `api.js`, `shared.js`. A visitor without a valid token is redirected to
`login.html?next=<page>`; the sidebar only lists modules the signed-in role may open.
