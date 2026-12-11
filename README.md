Current Version: pre-alpha.1

Developed with VS Code, Gemini, Cline
# FC27-Browser

A 3D browser-based football game built with **TypeScript**, **Three.js**, and **Rapier3D**, with the aim being to implement smooth 60+ FPS gameplay directly in the browser.

## Features

- **3D Physics & Gameplay:** Powered by Rapier3D for ball physics, collisions, and movement.
- **Broadcast Camera:** Dynamic camera tracking across the pitch.
- **Core Match Mechanics:** Close dribbling, power-bar shooting with curve control, throw-ins, and AI defenders & goalkeeper.
- **Match HUD:** Live scoreboard and match timer.

## Tech Stack

- [Vite](https://vitejs.dev/)
- [TypeScript](https://www.typescriptlang.org/)
- [Three.js](https://threejs.org/)
- [Rapier3D](https://rapier.rs/)

## Getting Started

### Prerequisites

- [Node.js](https://nodejs.org/) (v18 or higher recommended)

### Installation & Local Development

1. Clone the repository:
   ```bash
   git clone [https://github.com/nathanfungpy-cmyk/FC27-Browser.git](https://github.com/nathanfungpy-cmyk/FC27-Browser.git)
   cd FC27-Browser
   ```

2. Install dependencies:
   ```bash
   npm install
   ```

3. Start the development server:
   ```bash
   npm run dev
   ```

4. Build for production:
   ```bash
   npm run build
   ```

## Deployment

This project is deployed on [Vercel](https://vercel.com/).
