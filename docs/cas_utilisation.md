# Cas d'Utilisation — INF 4077 : Gestion de la Collecte des Déchets Ménagers

## 1. Acteurs du système
* **Client Standard** : dispose d'un quota hebdomadaire prédéfini (25 kg/semaine par défaut). Tout dépassement génère un supplément calculé automatiquement ou peut faire l'objet d'une collecte à la demande.
* **Client VIP** : bénéficie d'un abonnement étendu, d'une priorité de traitement et de conditions tarifaires préférentielles sur les collectes ponctuelles / express.
* **Employé (Personnel de collecte)** : consulte les collectes qui lui sont affectées (zone, jours, période, quantité, client) et met à jour l'état d'avancement (`AFFECTEE` -> `EN_COURS` -> `COLLECTEE`).
* **Administrateur** : enregistre le personnel (coordonnées, zone, responsabilités), affecte les employés aux collectes planifiées et à la demande, suit l'ensemble des collectes, clients et paiements, et exécute l'évaluation benchmark du chatbot.

---

## 2. Cas d'utilisation principaux

### CU-01 : Authentification et inscription
* **Acteurs** : Client Standard, Client VIP, Employé, Administrateur.
* **Scénario nominal** : l'utilisateur saisit son téléphone et son code PIN (ou crée un compte client en choisissant sa formule `STANDARD` ou `VIP` et sa zone). Le système vérifie les identifiants et redirige vers l'interface correspondant à son rôle (`client.html`, `employe.html` ou `admin.html`).

### CU-02 : Planification et calcul des frais / quotas
* **Acteurs** : Client Standard, Client VIP.
* **Scénario nominal** : le client choisit le type de service, la fréquence, la période/créneau, les jours souhaités et la quantité estimée en kg. Le système calcule automatiquement l'excédent éventuel par rapport au quota hebdomadaire (pour un client Standard) ou applique les règles/avantages VIP, puis affiche le montant total avant paiement.

### CU-03 : Demande de collecte hors planning (à la demande)
* **Acteurs** : Client Standard, Client VIP.
* **Scénario nominal** : le client soumet une collecte à la demande (ou express VIP) avec la quantité estimée et le moyen de paiement (MTN Mobile Money ou Orange Money). Le paiement est enregistré avec une référence unique et la collecte passe en attente d'affectation par l'administrateur.

### CU-04 : Gestion du personnel et affectation des collectes
* **Acteurs** : Administrateur.
* **Scénario nominal** : l'administrateur ajoute un membre du personnel (nom, téléphone, zone, code PIN, responsabilités) et affecte un employé à chaque collecte enregistrée.

### CU-05 : Exécution et mise à jour d'une collecte
* **Acteurs** : Employé.
* **Scénario nominal** : l'employé consulte sa liste de collectes affectées, passe la collecte en `EN_COURS` lors du passage, puis la marque `COLLECTEE` une fois terminée.

### CU-06 : Consultation de l'historique des paiements
* **Acteurs** : Client, Administrateur.
* **Scénario nominal** : le client consulte ses reçus/paiements (référence, motif, moyen, montant, statut) ; l'administrateur consulte l'ensemble des transactions du système.

### CU-07 : Assistance par chatbot et évaluation sur benchmark
* **Acteurs** : Tous les utilisateurs.
* **Scénario nominal** : l'utilisateur pose une question dans le chatbot sur les formules, quotas, jours/périodes, paiements ou personnel. L'utilisateur (ou l'administrateur) peut également lancer l'évaluation automatique sur le jeu de questions-réponses de benchmark afin d'obtenir le score de réussite.