'use client'
import {
    AlertDialog,
    AlertDialogAction,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogFooter,
    AlertDialogHeader,
    AlertDialogTitle,
    AlertDialogTrigger,
} from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import {
    Drawer,
    DrawerClose,
    DrawerContent,
    DrawerDescription,
    DrawerFooter,
    DrawerHeader,
    DrawerTitle,
    DrawerTrigger,
} from '@/components/ui/drawer'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { useTheme } from '@/contexts/ThemeContext'
import { useDeployment } from '@/hooks/useDeployment'

import { ArrowUpRightIcon, SunMoon, TextAlignStart } from 'lucide-react'

export default function Home() {
    const { toggleTheme } = useTheme()

    const { deployment, startDeployment } = useDeployment()

    return (
        <main className="grid h-screen grid-cols-24 p-4">
            <AlertDialog>
                <AlertDialogTrigger className="absolute top-4 right-4">
                    <Button variant="link" onClick={() => startDeployment()}>
                        Deploy Myself <ArrowUpRightIcon />
                    </Button>
                </AlertDialogTrigger>
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>{deployment?.status}</AlertDialogTitle>
                        <AlertDialogDescription>
                            {deployment?.message ?? deployment?.error ?? 'Deploying...'}
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogAction onClick={() => window.open('https://' + deployment?.url)}>
                            Open
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>

            <div className="col-span-24 flex flex-col gap-4">
                <div>
                    <Drawer direction="left">
                        <DrawerTrigger>
                            <Button variant="outline">
                                <TextAlignStart />
                            </Button>
                        </DrawerTrigger>
                        <DrawerContent>
                            <DrawerHeader>
                                <DrawerTitle>Are you absolutely sure?</DrawerTitle>
                                <DrawerDescription>This action cannot be undone.</DrawerDescription>
                            </DrawerHeader>
                            <DrawerFooter>
                                <DrawerClose>
                                    <Button variant="outline">Cancel</Button>
                                </DrawerClose>
                            </DrawerFooter>
                        </DrawerContent>
                    </Drawer>

                    <Button variant="outline" onClick={toggleTheme}>
                        <SunMoon />
                    </Button>

                    <Select>
                        <SelectTrigger className="w-45">
                            <SelectValue placeholder="Theme" />
                        </SelectTrigger>
                        <SelectContent>
                            <SelectItem value="light">Light</SelectItem>
                            <SelectItem value="dark">Dark</SelectItem>
                            <SelectItem value="system">System</SelectItem>
                        </SelectContent>
                    </Select>
                </div>

                <div className="flex-auto"></div>

                <Input placeholder="Type something..." />
                <Textarea placeholder="Type something..." />
            </div>
        </main>
    )
}
