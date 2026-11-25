import express, { type Request, type Response } from "express";

const app = express();
const port = process.env.PORT ?? 5000;

app.use(express.json());

app.get("/health", (_req: Request, res: Response): void => {
  res.json({ status: "healthy", service: "raktsetu-server" });
});

if (process.env.NODE_ENV !== "test") {
  app.listen(port, () => {
    // Server startup
  });
}

export { app };
