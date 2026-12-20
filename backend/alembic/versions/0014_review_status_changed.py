"""Record reliable review status transitions; legacy dates remain unknown."""

from alembic import op
import sqlalchemy as sa

revision = "0014_review_status_changed"
down_revision = "0013_open_reviews"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("order_reviews", sa.Column("status_changed_at", sa.DateTime(timezone=True), nullable=True))


def downgrade():
    op.drop_column("order_reviews", "status_changed_at")
