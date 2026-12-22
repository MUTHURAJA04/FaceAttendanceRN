import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  completeLogtoCallback,
  refreshLogtoToken,
  restoreLogtoSession,
  signOutLogto,
  startLogtoSignIn,
} from '../services/logtoAuth';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [isLoaded, setIsLoaded] = useState(false);
  const [session, setSession] = useState(null);

  useEffect(() => {
    restoreLogtoSession()
      .then(s => setSession(s))
      .finally(() => setIsLoaded(true));
  }, []);

  const signInWithLogto = useCallback(async () => {
    await startLogtoSignIn();
  }, []);

  const handleOAuthCallback = useCallback(async url => {
    const s = await completeLogtoCallback(url);
    if (s) {
      setSession(s);
    }
    return s;
  }, []);

  const signOut = useCallback(async () => {
    await signOutLogto();
    setSession(null);
  }, []);

  const getToken = useCallback(async () => {
    return refreshLogtoToken();
  }, []);

  return (
    <AuthContext.Provider
      value={{
        isLoaded,
        isSignedIn: Boolean(session?.user),
        user: session?.user || null,
        signInWithLogto,
        handleOAuthCallback,
        signOut,
        getToken,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
