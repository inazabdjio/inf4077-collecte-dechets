# INF 4077 — Application de Gestion de la Collecte des Déchets Ménagers

Application web responsive et application Android légère (< 5 Mo) construite avec un **backend Python (FastAPI)** connecté à **PostgreSQL (Neon)** et déployable sur **Render**, accompagnée d'un **frontend HTML/CSS/JS** structuré par rôle et d'un **chatbot avec évaluation benchmark**.

## Architecture du projet

```text
INF4077-COLLECTE-DECHETS/
├── .github/
│   └── workflows/
│       └── build-apk.yml
├── backend/
│   ├── .env.example
│   ├── auth_utils.py
│   ├── chatbot_service.py
│   ├── collection_service.py
│   ├── database.py
│   ├── main.py
│   ├── models.py
│   ├── requirements.txt
│   └── schemas.py
├── docs/
│   └── cas_utilisation.md
├── frontend/
│   ├── assets/
│   │   └── icons/
│   ├── css/
│   │   └── style.css
│   ├── js/
│   │   ├── api.js
│   │   ├── auth.js
│   │   ├── client.js
│   │   ├── employe.js
│   │   ├── admin.js
│   │   └── chatbot.js
│   ├── admin.html
│   ├── client.html
│   ├── employe.html
│   ├── index.html
│   ├── manifest.json
│   └── sw.js
├── .gitignore
└── README.md