<template>
	<div class="simulate">
		<h1>Simulate</h1>
	</div>
</template>

<script setup>
    /*
        ## The simulate screen contains 3 sections:
        * 1. The stock list, which is a scrollable list of all the stocks that we have data for
           - Stocks that the user holds are hightlight and placed at the top of the list.
           - Stocks the user previously traded are placed under the held stocks, followed by anything that is not held or traded.
           - Each stock has a mini chart that shows today's price movement, and a green or red % change indicator.
        * 2. Main display, which is a vertical flex box that contains: 
           - a stock chart that renders the price as a line graph, and the volume as a bar graph. the player's action are dotted on the line, a red dot for a sell, and a green dot for a buy. When hovered over the dot, a tooltip showw the action, price and amount of the trade, if the player left a note, the note is also shown in the tooltip. Events related to the stock are dotted as an orange dot, and when hovered over, a tooltip shows the event title and summary.
           - a stock info panel
           - a scrollable list of event cards under the list, it contains all events across all stocks, but it will display only the most recent 50 events. older events are discarded as new events come in. The event cards are sorted by date, with the most recent events at the top. Each event card contains the event title, summary, date and the related links under the title.
        * 3. The trade panel, it contains these buttons: Buy, Sell, Limited Buy, Limited Sell, Stop Loss. Under these buttons, there is a list of pending orders, players can cancel them by clicking on the "x" button on the right side of the order. When player clicks on an action button, the game pauses and a modal pops up for them to enter the details of the trade. The game resumes when the modal closes.

        ## Status Bar:
            A status bar displays at the top of the screen. 
            On the left, we have the simulation's date and time, the player's total net worth. then the "just hold" strategy's net worth, the "Just hold" strategy's net worth is calculated by assuming the player bought the current stock with all their cash at the start of the simulation, and just held it until now. Each stock will have a different "just hold" strategy's net worth.
            On the right we have a restart button, controls for pausing and resuming the simulation, and a speed control for the simulation. The speed control is a slider that allows the player to adjust the speed of the simulation from 0.1x to 10x. The default speed is 1x. Which means 1 tick per second.

         ## Random Trade player:
            Random trade will be a fake player who makes 1 random trade every 1 to 100 tick (a tick is when time passes and a new row of price data is rendered for the current stock), the random action can be buy or sell of random amounts, buying require the fake player to have enough fund.
     */
</script>

<style scoped>
.simulate {
	padding: 1rem;
}
</style>
