import { Hono } from "hono";

// The guest index is part of the people directory now.
export const guestsRoute = new Hono();

guestsRoute.get("/guests", (c) => c.redirect("/people", 301));
