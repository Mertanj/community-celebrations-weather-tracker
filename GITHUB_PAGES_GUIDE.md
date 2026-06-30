# GitHub Pages Guide

This project is ready for GitHub Pages using the prebuilt [docs](/Users/mertyilmaz/Documents/Codex/2026-06-30/request-community-celebrations-weather-tracker-what/docs) folder.

## Easiest path

Use your personal GitHub account and publish from the `docs` folder on the `main` branch.

## What you need

- A GitHub account
- A new empty repository on GitHub

Suggested repo name:

- `community-celebrations-weather-tracker`

## Browser-first steps

1. Sign in to GitHub.
2. Create a new repository named `community-celebrations-weather-tracker`.
3. Leave it public for the easiest Pages setup.
4. In this local project folder, keep the `docs` folder exactly as it is.
5. Upload the full project folder contents to the new GitHub repo.
6. In GitHub, open the repository `Settings`.
7. Open `Pages` in the left sidebar.
8. Under `Build and deployment`:
   - Source: `Deploy from a branch`
   - Branch: `main`
   - Folder: `/docs`
9. Save.
10. Wait a few minutes.
11. Your site should appear at:
   - `https://YOUR_GITHUB_USERNAME.github.io/community-celebrations-weather-tracker/`

## Terminal path

If you prefer terminal later, run these commands after creating the empty GitHub repo:

```bash
cd "/Users/mertyilmaz/Documents/Codex/2026-06-30/request-community-celebrations-weather-tracker-what"
git init
git add .
git commit -m "Publish Community Celebrations Weather Tracker v1"
git branch -M main
git remote add origin https://github.com/YOUR_GITHUB_USERNAME/community-celebrations-weather-tracker.git
git push -u origin main
```

Then do the same `Settings` -> `Pages` step and choose:

- Branch: `main`
- Folder: `/docs`

## Important note

The public website uses the static `docs` build. If you make design or logic changes later, regenerate the Pages bundle with:

```bash
cd "/Users/mertyilmaz/Documents/Codex/2026-06-30/request-community-celebrations-weather-tracker-what"
python3 prepare_github_pages.py
```

Then push the updated files to GitHub again.
