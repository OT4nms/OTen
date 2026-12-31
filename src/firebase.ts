import { initializeApp } from "firebase/app";
import { browserLocalPersistence, getAuth, GoogleAuthProvider, setPersistence } from "firebase/auth";
import {
  doc,
  getDocFromServer,
  getFirestore,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  type Firestore,
} from "firebase/firestore";
type FirebaseClientConfig = {
  apiKey: string;
  authDomain: string;
  projectId: string;
  storageBucket: string;
  messagingSenderId: string;
  appId: string;
  measurementId: string;
  firestoreDatabaseId: string;
  oAuthClientId: string;
  recaptchaSiteKey: string;
};

declare const __OTEN_FIREBASE_CONFIG__: Partial<FirebaseClientConfig> | undefined;

const injectedConfig: Partial<FirebaseClientConfig> =
  typeof __OTEN_FIREBASE_CONFIG__ !== "undefined" && __OTEN_FIREBASE_CONFIG__ ? __OTEN_FIREBASE_CONFIG__ : {};
const viteEnv = (import.meta as unknown as { env?: Record<string, string | undefined> }).env ?? {};

const firebaseConfig: FirebaseClientConfig = {
  apiKey: viteEnv.VITE_FIREBASE_API_KEY || injectedConfig.apiKey || "",
  authDomain: viteEnv.VITE_FIREBASE_AUTH_DOMAIN || injectedConfig.authDomain || "",
  projectId: viteEnv.VITE_FIREBASE_PROJECT_ID || injectedConfig.projectId || "",
  storageBucket: viteEnv.VITE_FIREBASE_STORAGE_BUCKET || injectedConfig.storageBucket || "",
  messagingSenderId: viteEnv.VITE_FIREBASE_MESSAGING_SENDER_ID || injectedConfig.messagingSenderId || "",
  appId: viteEnv.VITE_FIREBASE_APP_ID || injectedConfig.appId || "",
  measurementId: viteEnv.VITE_FIREBASE_MEASUREMENT_ID || injectedConfig.measurementId || "",
  firestoreDatabaseId: viteEnv.VITE_FIREBASE_DATABASE_ID || injectedConfig.firestoreDatabaseId || "(default)",
  oAuthClientId: viteEnv.VITE_FIREBASE_OAUTH_CLIENT_ID || injectedConfig.oAuthClientId || "",
  recaptchaSiteKey: viteEnv.VITE_FIREBASE_RECAPTCHA_SITE_KEY || injectedConfig.recaptchaSiteKey || "",
};

const app = initializeApp(firebaseConfig);

const dbId = firebaseConfig.firestoreDatabaseId;

function createFirestoreInstance(): Firestore {
  if (typeof window !== "undefined" && typeof indexedDB !== "undefined") {
    try {
      return initializeFirestore(
        app,
        {
          localCache: persistentLocalCache({
            tabManager: persistentMultipleTabManager(),
          }),
        },
        dbId || undefined
      );
    } catch {
      // Fallback if another tab or restricted browsing mode prevents persistent cache init
    }
  }
  return dbId ? getFirestore(app, dbId) : getFirestore(app);
}

export const db: Firestore = createFirestoreInstance();
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: "select_account" });

setPersistence(auth, browserLocalPersistence).catch(() => {
  // Fallback to Firebase default persistence if IndexedDB is restricted
});

export enum OperationType {
  CREATE = "create",
  UPDATE = "update",
  DELETE = "delete",
  LIST = "list",
  GET = "get",
  WRITE = "write",
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error("Firestore Error: ", JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection() {
  try {
    await getDocFromServer(doc(db, "test", "connection"));
  } catch (error) {
    if (error instanceof Error && error.message.includes("the client is offline")) {
      console.error("Please check your Firebase configuration.");
    }
  }
}

void testConnection();

export { app, firebaseConfig };
