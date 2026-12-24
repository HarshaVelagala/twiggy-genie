export async function closeServiceResources({ closeMcpTransports, server, disconnectDatabase }) {
  const errors = [];
  try { await closeMcpTransports(); } catch (error) { errors.push(error); }
  try {
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  } catch (error) { errors.push(error); }
  try { await disconnectDatabase(); } catch (error) { errors.push(error); }
  if (errors.length) throw new AggregateError(errors, "One or more service resources failed to close cleanly");
}
