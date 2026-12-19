// Loaded only in the isolated Next.js child. Refuse outbound TCP including model requests.
import net from "node:net";
const connect = net.Socket.prototype.connect;
net.Socket.prototype.connect = function (...args) {
  const raw = Array.isArray(args[0]) ? args[0] : args;
  const options = typeof raw[0] === "object" ? raw[0] : { port: raw[0], host: raw[1] };
  if (!["127.0.0.1", "localhost", "::1"].includes(options.host) || ![3177, 3178].includes(Number(options.port))) {
    throw new Error("Blocked non-fixture connection");
  }
  return connect.apply(this, args);
};
