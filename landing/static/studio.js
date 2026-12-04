import { connectToShell } from "/_static/app_contract.js";
import { installElementContextMenu } from "/_static/context_menu.js";

let handshake;
const connection = connectToShell({
  onHandshake(value) {
    handshake = value;
    connection.location(location.pathname, document.title);
  },
});
installElementContextMenu({connection, handshake: () => handshake});
