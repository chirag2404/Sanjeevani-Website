import { initializeApp } from "firebase/app";
import { getDatabase } from "firebase/database";
import { getAuth } from "firebase/auth";

// TODO: Replace this object with your own Firebase project configuration
// 1. Go to console.firebase.google.com
// 2. Click the Web icon (</>) to add an app
// 3. Copy the firebaseConfig object and paste it below
const firebaseConfig = {
  apiKey: "AIzaSyA_WIgm9RzECTQwQwzjBYVcFblkDHcafss",
  authDomain: "saaksham-7599f.firebaseapp.com",
  databaseURL: "https://saaksham-7599f-default-rtdb.firebaseio.com",
  projectId: "saaksham-7599f",
  storageBucket: "saaksham-7599f.firebasestorage.app",
  messagingSenderId: "765622291571",
  appId: "1:765622291571:web:8f4d6e971f7f757efeae06",
  measurementId: "G-6DX4VZ465C"
};

// Initialize Firebase
const app = initializeApp(firebaseConfig);

// Initialize Realtime Database and get a reference to the service
export const db = getDatabase(app);
export const auth = getAuth(app);
