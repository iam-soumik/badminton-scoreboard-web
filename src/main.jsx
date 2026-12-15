import React from 'react'
import ReactDOM from 'react-dom/client'
import { Provider } from 'react-redux'
import { store } from './redux/store'
import App from './App'
import VersionManager from './components/VersionManager'
import './index.css'

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <Provider store={store}>
      <VersionManager><App /></VersionManager>
    </Provider>
  </React.StrictMode>
)

if (import.meta.env.PROD && "serviceWorker" in navigator) {
  navigator.serviceWorker.register(import.meta.env.BASE_URL + "recovery-sw.js", { updateViaCache: "none" })
    .catch(error => console.warn("Offline application shell unavailable:", error));
}
