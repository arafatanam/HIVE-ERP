import { registerRootComponent } from 'expo';
import './tracking';   // the background task must be defined before the app starts
import App from './App';
registerRootComponent(App);
