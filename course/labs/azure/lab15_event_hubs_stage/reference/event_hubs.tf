# Lab 15 reference solution: an Event Hubs stage for the payment events, as an ADDITION to infra/terraform/main.tf.
# It reuses the names declared there (local.name_prefix, local.tags, the resource group and the Databricks workspace).
# It has NOT been applied to a subscription. Check argument names against the azurerm provider version you pin.

resource "azurerm_eventhub_namespace" "payments" {
  name                = "evhns-${local.name_prefix}"
  resource_group_name = azurerm_resource_group.this.name
  location            = azurerm_resource_group.this.location
  sku                 = "Standard" # the Kafka endpoint needs Standard or higher
  capacity            = 1
  minimum_tls_version = "1.2"
  tags                = local.tags
}

resource "azurerm_eventhub" "payment_events" {
  name              = "payment-events"
  namespace_id      = azurerm_eventhub_namespace.payments.id
  partition_count   = 4 # the ceiling for parallel readers in one consumer group
  message_retention = 3 # days: long enough to replay after a weekend outage
}

resource "azurerm_eventhub_consumer_group" "bronze" {
  name                = "bronze-ingest"
  namespace_name      = azurerm_eventhub_namespace.payments.name
  eventhub_name       = azurerm_eventhub.payment_events.name
  resource_group_name = azurerm_resource_group.this.name
}

# The Databricks workspace identity may read this one event hub, nothing else. No connection string, no key.
resource "azurerm_role_assignment" "databricks_eventhub_receiver" {
  scope                = azurerm_eventhub.payment_events.id
  role_definition_name = "Azure Event Hubs Data Receiver"
  principal_id         = azurerm_databricks_workspace.this.storage_account_identity[0].principal_id
}
