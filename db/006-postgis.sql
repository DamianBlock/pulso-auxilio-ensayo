-- La primera y única invitación de administración se provisiona fuera de la app.
CREATE UNIQUE INDEX pilot_admin_invite ON pilot_invites(role) WHERE role = 'admin';
