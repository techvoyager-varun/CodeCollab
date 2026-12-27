# CodeCollab frontend

Next.js App Router with React, Tailwind CSS, Monaco and Socket.IO.

Use the [root setup and verification guide](../README.md) to start the API, configure the database and run both services. For a separate frontend process, run `npm ci` and `npm run dev` here. The included `.env.example` describes optional API origin overrides.

The development and build scripts copy the pinned Monaco distribution and its license into `public/monaco`. The generated directory is ignored by Git. Fonts are served through the app. Run `npm run lint` and `npm run build` before publishing frontend changes.
