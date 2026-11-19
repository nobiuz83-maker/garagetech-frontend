import { useContext } from "react";
import { ClientApiToolbarContext } from "./clientApiToolbarContext";

export default function ClientApiToolbar() {
  return useContext(ClientApiToolbarContext);
}
