"use client";

import { createContext, useContext, type ReactNode } from "react";

const PublicDatabaseContext = createContext(false);
const PublicRegistrationContext = createContext(false);

export function PublicRuntimeProvider({
  children,
  databaseEnabled,
  registrationOpen,
}: {
  children: ReactNode;
  databaseEnabled: boolean;
  registrationOpen: boolean;
}) {
  return (
    <PublicDatabaseContext.Provider value={databaseEnabled}>
      <PublicRegistrationContext.Provider value={registrationOpen}>
        {children}
      </PublicRegistrationContext.Provider>
    </PublicDatabaseContext.Provider>
  );
}

export function useDatabaseBackend() {
  return useContext(PublicDatabaseContext);
}

export function useRegistrationOpen() {
  return useContext(PublicRegistrationContext);
}
