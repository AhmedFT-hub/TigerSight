import { useState, useEffect } from 'react'
import {
  Button,
  Typography,
  SelectLegacy,
  Drawer,
  DrawerContent,
  DrawerHeader,
  DrawerTitle,
  DrawerBody,
  DrawerFooter,
  DrawerClose,
} from 'ft-design-system'
import type { GlobalFilters } from '../types/metrics'
import { useTransporters } from '../hooks/useTransporters'
import { useConsignees } from '../hooks/useConsignees'

interface FilterPaneProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  globalFilters: GlobalFilters
  onFiltersChange: (filters: Partial<GlobalFilters>) => void
  transporterPtlOnly?: boolean
}

export default function FilterPane({
  open,
  onOpenChange,
  globalFilters,
  onFiltersChange,
  transporterPtlOnly = false,
}: FilterPaneProps) {
  const { transporters, isLoading: transportersLoading } = useTransporters(transporterPtlOnly)
  const { consignees, isLoading: consigneesLoading } = useConsignees()

  // Local state for filter values (allows cancel without applying)
  const [localTransporterId, setLocalTransporterId] = useState<string | undefined>(
    globalFilters.transporterId
  )
  const [localConsigneeId, setLocalConsigneeId] = useState<string | undefined>(
    globalFilters.consigneeId
  )

  // Sync local state when globalFilters change (e.g., when drawer opens)
  useEffect(() => {
    if (open) {
      setLocalTransporterId(globalFilters.transporterId)
      setLocalConsigneeId(globalFilters.consigneeId)
    }
  }, [open, globalFilters.transporterId, globalFilters.consigneeId])

  const handleTransporterChange = (value: string | number) => {
    const normalizedValue = String(value ?? '')
    setLocalTransporterId(normalizedValue || undefined)
  }

  const handleConsigneeChange = (value: string | number) => {
    const normalizedValue = String(value ?? '')
    setLocalConsigneeId(normalizedValue || undefined)
  }

  const handleReset = () => {
    setLocalTransporterId(undefined)
    setLocalConsigneeId(undefined)
  }

  const handleApply = () => {
    const selectedTransporter = transporters.find(
      (t) => t.value === localTransporterId
    )
    const selectedConsignee = consignees.find(
      (c) => c.value === localConsigneeId
    )
    onFiltersChange({
      transporterId: localTransporterId,
      transporterName: selectedTransporter?.label || 'All Transporters',
      consigneeId: localConsigneeId,
      consigneeName: selectedConsignee?.label || 'All Consignees',
    })
    onOpenChange(false)
  }

  const handleClose = () => {
    // Reset local state to globalFilters when closing without applying
    setLocalTransporterId(globalFilters.transporterId)
    setLocalConsigneeId(globalFilters.consigneeId)
    onOpenChange(false)
  }

  return (
    <Drawer open={open} onOpenChange={(isOpen) => { if (!isOpen) handleClose() }}>
      <DrawerContent width={480} placement="right">
        <DrawerHeader>
          <DrawerTitle>Filters</DrawerTitle>
          <DrawerClose />
        </DrawerHeader>

        <DrawerBody>
          {/* Other filters section */}
          <div>
            <Typography
              variant="body-secondary-medium"
              style={{
                fontSize: 'var(--font-size-sm)',
                color: 'var(--primary)',
                marginBottom: 'var(--spacing-x4)',
              }}
            >
              Other filters
            </Typography>

            {/* Transporter filter */}
            <div style={{ marginBottom: 'var(--spacing-x4)' }}>
              <label
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 'var(--spacing-x1)',
                  marginBottom: 'var(--spacing-x2)',
                }}
              >
                <Typography
                  variant="body-secondary-medium"
                  style={{ fontSize: 'var(--font-size-sm)', color: 'var(--text-primary)' }}
                >
                  Transporter
                </Typography>
                <span style={{ color: 'var(--text-critical)' }}>*</span>
              </label>
              <SelectLegacy
                value={localTransporterId || ''}
                onChange={handleTransporterChange}
                placeholder={transportersLoading ? 'Loading...' : 'Select transporter'}
                options={[
                  { value: '', label: 'All Transporters' },
                  ...transporters.map((transporter) => ({
                    value: transporter.value,
                    label: transporter.label,
                  })),
                ]}
                style={{ width: '100%' }}
              />
            </div>

            {/* Consignee filter */}
            <div style={{ marginBottom: 'var(--spacing-x4)' }}>
              <label
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 'var(--spacing-x1)',
                  marginBottom: 'var(--spacing-x2)',
                }}
              >
                <Typography
                  variant="body-secondary-medium"
                  style={{ fontSize: 'var(--font-size-sm)', color: 'var(--text-primary)' }}
                >
                  Consignee
                </Typography>
              </label>
              <SelectLegacy
                value={localConsigneeId || ''}
                onChange={handleConsigneeChange}
                placeholder={consigneesLoading ? 'Loading...' : 'Select consignee'}
                options={[
                  { value: '', label: 'All Consignees' },
                  ...consignees.map((consignee) => ({
                    value: consignee.value,
                    label: consignee.label,
                  })),
                ]}
                style={{ width: '100%' }}
              />
            </div>
          </div>
        </DrawerBody>

        <DrawerFooter style={{ display: 'flex', justifyContent: 'flex-end', gap: 'var(--spacing-x2)' }}>
          <Button variant="secondary" onClick={handleReset}>
            Reset all
          </Button>
          <Button variant="primary" onClick={handleApply}>
            Apply
          </Button>
        </DrawerFooter>
      </DrawerContent>
    </Drawer>
  )
}
