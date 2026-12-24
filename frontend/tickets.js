/* Copyright (c) 2026 Udjat contributors. All rights reserved. */
function ticketsFor(museum) {
  const ticket = museum?.ticket;
  if (!ticket) return null;
  return {
    ...ticket,
    note: ticket.price_note,
    source: ticket.price_source_url,
    checked: ticket.last_checked,
  };
}
