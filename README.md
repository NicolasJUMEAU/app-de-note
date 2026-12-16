# App de note

Une petite appli de notes rapides pour Windows. Elle reste ouverte en fond et
s'affiche comme une **bulle qui sort du haut de l'écran** quand tu approches la
souris du bord supérieur, au centre. Elle se replie toute seule quand la souris
s'éloigne.

## Ce que fait l'appli

- **Bulle en haut de l'écran** : colle ta souris tout en haut, au milieu de l'écran, et la bulle descend.
- **Plusieurs notes avec des onglets** :
  - `+` (ou `Ctrl+T`) pour créer une note ;
  - double-clic sur un onglet pour le renommer (`Entrée` pour valider, `Échap` pour annuler) ;
  - `×` sur un onglet pour supprimer la note (une confirmation est demandée si elle n'est pas vide).
- **Sauvegarde automatique dans un dossier du Bureau** : chaque note est un fichier texte
  (`.txt`) dans le dossier **`Mes notes`** sur ton Bureau. Le nom du fichier est le nom de l'onglet.
  - Tu peux ouvrir ces fichiers avec le Bloc-notes, les copier ou les sauvegarder où tu veux.
  - Un fichier `.txt` que tu ajoutes toi-même dans ce dossier apparaît comme un nouvel onglet à la prochaine ouverture de la bulle.
  - Une note supprimée part dans la **Corbeille** : tu peux la récupérer.
  - Le bouton 📁 (ou le menu de l'icône) ouvre ce dossier.
- **Épingle 📌** : garde la bulle ouverte même quand la souris s'éloigne.
- **Raccourci clavier** `Ctrl+Alt+N` : ouvre ou ferme la bulle n'importe quand.
- **`Échap`** dans la zone de texte : replie la bulle.
- **Icône dans la zone de notification** (en bas à droite, près de l'heure, parfois cachée derrière la flèche `^`) :
  - clic gauche : ouvre ou ferme la bulle ;
  - clic droit : menu avec « Lancer au démarrage de Windows » et « Quitter ».
- **Lancement au démarrage de Windows** : activé automatiquement avec la version installée (le `.exe`).
  Avec `npm start`, cette option est grisée, c'est normal.

## Installer et lancer (la première fois)

Ouvre **PowerShell** et tape ces commandes une par une :

```powershell
cd $HOME\Documents
git clone https://github.com/NicolasJUMEAU/app-de-note.git
cd app-de-note
npm install
npm start
```

L'appli démarre sans fenêtre visible : approche la souris du haut de l'écran, au centre.
Pour l'arrêter : clic droit sur l'icône dans la zone de notification, puis « Quitter »
(ou `Ctrl+C` dans PowerShell).

## Mettre à jour (les fois suivantes)

Quitte l'appli, puis dans PowerShell :

```powershell
cd $HOME\Documents\app-de-note
git pull
npm install
npm start
```

## Créer l'installateur Windows (.exe)

```powershell
npm run build
```

L'installateur est créé dans le dossier `dist\` (par exemple `dist\App de note Setup 1.0.0.exe`).
Double-clique dessus pour installer l'appli : elle se lancera ensuite à chaque démarrage de Windows.
Windows peut afficher « Windows a protégé votre ordinateur » parce que l'appli n'est pas signée :
clique sur « Informations complémentaires » puis « Exécuter quand même ».

## Organisation du code

| Fichier | Rôle |
| --- | --- |
| `src/main.js` | Fenêtre bulle, détection de la souris, icône de notification |
| `src/preload.js` | Pont sécurisé entre la page et le reste de l'appli |
| `src/index.html` | Structure de la bulle |
| `src/style.css` | Couleurs et apparence (les couleurs sont en haut du fichier) |
| `src/renderer.js` | Onglets, saisie, sauvegarde automatique |
| `src/storage.js` | Enregistrement des notes en fichiers `.txt` dans `Bureau\Mes notes` |
| `assets/` | Icônes de l'appli et de la zone de notification |

Les réglages (taille de la bulle, délai de repli, raccourci clavier…) sont en haut de `src/main.js`.
