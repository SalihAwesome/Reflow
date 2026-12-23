// Resolves with the worker's answer, or with false when it does not answer in time.
export function askWorker(worker: ServiceWorker, message: object, limitMs = 2_000) {
  return new Promise<unknown>((resolve) => {
    const channel = new MessageChannel();
    const timeout = setTimeout(() => finish(false), limitMs);
    function finish(answer: unknown) {
      clearTimeout(timeout);
      channel.port1.close();
      resolve(answer);
    }
    channel.port1.onmessage = (event) => finish(event.data);
    worker.postMessage(message, [channel.port2]);
  });
}
