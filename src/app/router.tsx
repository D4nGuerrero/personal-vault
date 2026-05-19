import { createBrowserRouter } from "react-router-dom";
import { AppShell } from "./AppShell";
import { HomePage } from "../pages/HomePage";

export const router = createBrowserRouter(
  [
    {
      path: "/",
      element: <AppShell />,
      children: [{ index: true, element: <HomePage /> }],
    },
  ],
  {
    basename: "/personal-vault",
  },
);
