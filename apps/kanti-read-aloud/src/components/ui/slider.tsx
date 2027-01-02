import { Slider as SliderPrimitive } from "@base-ui/react/slider"
import { cn } from "@/lib/utils"

function Slider({
  className,
  ...props
}: SliderPrimitive.Root.Props & { className?: string }) {
  return (
    <SliderPrimitive.Root data-slot="slider" className={cn("w-full", className)} {...props}>
      <SliderPrimitive.Control className="flex w-full touch-none items-center py-3 select-none">
        <SliderPrimitive.Track className="relative h-1.5 w-full rounded-full bg-muted select-none">
          <SliderPrimitive.Indicator className="absolute h-full rounded-full bg-primary select-none" />
          <SliderPrimitive.Thumb
            aria-label="Playback speed"
            className="absolute top-1/2 size-5 -translate-y-1/2 rounded-full border-2 border-primary bg-background shadow outline-none select-none focus-visible:ring-3 focus-visible:ring-ring/50"
          />
        </SliderPrimitive.Track>
      </SliderPrimitive.Control>
    </SliderPrimitive.Root>
  )
}

export { Slider }
