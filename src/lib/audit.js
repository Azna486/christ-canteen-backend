// Writes a tamper-proof audit record (the table blocks edits and deletes).
async function audit(db, { actorId, canteenId, entityType, entityId, action, before, after, ip }) {
  await db.query(
    `INSERT INTO audit_logs (actor_user_id, canteen_id, entity_type, entity_id, action, before_data, after_data, ip_address)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
    [actorId || null, canteenId || null, entityType, String(entityId), action,
      before ? JSON.stringify(before) : null, after ? JSON.stringify(after) : null, ip || null]
  );
}

module.exports = { audit };
