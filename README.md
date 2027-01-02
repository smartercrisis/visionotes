# Visionotes · Smarter Crisis

A focused creative studio for ideas that evolve into stories, series, content pieces, projects, assets, timelines, and budgets.

Designed with a dark luxury aesthetic — carbon black, charcoal, ivory, gold, crimson, and aqua.

---

## Live App

- **Web / PWA / iPhone Home Screen:**  
  https://smartercrisis.github.io/visionotes/

- **Downloads (Android APK + iOS IPA):**  
  https://github.com/smartercrisis/visionotes/releases

---

## Features

- **Execution-style Project Board**  
  Projects grouped across 5 stages: `Idea → Developing → Drafting → Publishing → Done`.

- **Project Workspace**  
  Topic and instructions pinned at the top, plus connected Content, Timeline, Budget entries, and Assets.

- **Content & Notes Editor**  
  Every note starts with a **Topic** and a large **Long content** area. Supports series, status, linked projects, tags, and inline `#hashtags`.

- **Automatic Budget Roll-up**  
  Log income and expenses inside any project; they flow automatically into the global **Budget** tab.  
  Also supports **General Income / General Expenses** not tied to a project, optional per-project budget caps, and auto-timeline logging.

- **Creative Assets Library**  
  Upload images, PDFs, audio, or receipts; attached directly to projects and saved in the `assets/` folder.

- **Timeline & Progress Trail**  
  Dated notes, tasks, reminders, sources, and links — globally and per project.

- **Global Search & Hashtags**  
  Search across projects, notes, assets, timeline entries, and budget labels/amounts. Clickable `#tag` chips filter everything instantly.

- **Real Internal Storage (`Documents/Visionotes/`)**  
  On Android, the app writes plain Markdown files directly to internal storage like a native app:
  ```text
  Documents/Visionotes/
    workspace.json
    general-budget.md
    project-<id>-<slug>.md
    note-<id>-<slug>.md
    assets/
