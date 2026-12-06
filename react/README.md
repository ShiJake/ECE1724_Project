# **Frontend: React with Tailwind CSS and ShadCN**

## Setup

Needs [Node.js](http://Node.js) 22+

Make sure the backend express server and the appropriate Docker environment (with the PostgreSQL database) is already running

```  
cd react 
npm install  
npm run dev  
```

The frontend will now be accessible by navigating to [http\://localhost:5173/](http://localhost:5173/) in a browser of your choosing.

# **File Organization**

## Routes

### Login.tsx

Default landing page where users create new accounts or sign into existing ones using BetterAuth.

Upon authentication, users are automatically redirected to their Dashboard page. If a user accesses this page with an existing session cookie from a previous authentication in their browser, this page is bypassed and they are automatically redirected to their dashboard page

### Dashboard.tsx

Requires user authenticated session cookie to access. Fetches and displays a summary of a user’s stock watches, and polls the backend every 10 seconds for live updates. Also displays live notifications if any alert thresholds are triggered.

Users can 

* Create new stock watches via a form on this page  
* Delete stock watches by clicking on the stock watch component’s red ‘X’ button  
* Download or upload entire stock watch portfolio JSON files  
* Navigate to a stock watch’s corresponding WatchDetails page via the stock watch component’s ‘view more’ link  
* Sign out and return to the Login page via a logout button at the bottom of the page

Unauthenticated users who try to access this page are automatically redirected back to the Login page. 

If the frontend fails to fetch data from the backend on page refresh, the stock watch list is replaced by an error message, and users will need to reload the page to retry. 

If data fetching fails while polling for live data updates rather than on page refresh, previous stock watch data is not replaced, and a dismissable error notification appears instead. 

### WatchDetails.tsx

Requires user authenticated session cookie to access. Fetches and displays a more detailed overview of a user’s stock watch (including price history), and polls the backend every 10 seconds for live updates. Also displays live notifications if any alert thresholds are triggered.

Users can 

* Upload a photo as a personalized display icon for this stock watch using a button at the top of this page. This icon will be visible from both the stock watch’s WatchDetails page, as well as its stock watch display component in the Dashboard page  
* Reset triggered alerts via toggle switches, allowing the backend to send emails on subsequent triggers  
* Make edits to the stock watch’s purchased price and desired gain/loss alert thresholds  
* Download the stock’s price history as a CSV file  
* Navigate back to their Dashboard via a back button at the bottom of the page

Unauthenticated users who try to access this page are automatically redirected back to the Login page. 

If the frontend fails to fetch data from the backend on page refresh, the stock watch data is replaced by an error message, and users will need to reload the page to retry. 

If data fetching fails while polling for live data updates rather than on page refresh, previous stock watch data is not replaced, and a dismissable error notification appears instead. 

Stockwatches created for previously untracked stocks will not have enough price history data to display a price history chart. A simple ‘Not Enough Data’ message is displayed instead. 

## Components

### ui

This folder contains shadcn components used in this project

### AlertLabel.tsx

Displays a stockwatch’s alert status in text (Triggered/Live/Resetting) along with an orange icon if the alert has been triggered  
   
Used in WatchDetails.tsx

### AlertPopups.tsx

Displays a popup live alert when the backend triggers an alert and sends an SSE event to the frontend. 

Used in Dashboard.tsx and WatchDetails.tsx

### Banner.tsx

The blue banner at the top of every page with the ‘Stock Watch’ header. 

### ChangePctLabel.tsx

Displays a stock watch’s current price relative to the purchased price as a percentage. 

* If the percentage is positive, this component’s border and text are green, and a green up-wards arrow icon is displayed as well  
* If the percentage is negative, this component’s border and text are red, and a red down-wards arrow icon is displayed as well  
* Newly-created stockwatches for previously untracked stockwatches will briefly have no updated price data, in which case the ChangePctLabel component displays a grey “N/A” message

Used in WatchCard.tsx and WatchDetails.tsx

### Chart.tsx

Displays a stock watch’s price history, as well as gain and loss thresholds in a line chart, and provides a download button to download price history as a CSV. 

Used in WatchDetails.tsx

### LoginForm.tsx

A form allowing users to sign in or create a new account. Used in Login.tsx

Basic Input Validation (before BetterAuth checks for valid account details) is managed by Login.tsx, but is as follows:

* Email must be a non-empty string  
* Password must be a non-empty string  
* Username and Confirm Password are only visible and needed when creating a new account  
  * Username must be a non-empty string  
  * Confirm Password must match Password completely

### Logo.tsx

Displays a stock watch’s user-uploaded photo as an icon, or a default camera icon if no photo has been uploaded yet. 

Used in WatchCard.tsx and WatchDetails.tsx

### WatchCard.tsx

Used to display a compact summary of a stock watch on the Dashboard. Displays the following

* User-uploaded photo icon (See Logo.tsx)  
* Stock Ticker  
* Orange alert icon if one of the stock watch’s alerts has been triggered  
* Link to navigate to the stock watch’s WatchDetails page   
* Stock’s current price as a percentage of stock watch’s purchased price (See ChangePctLabel.tsx)   
* Red ‘X’ button to delete the stock watch

### WatchForm.tsx

A form allowing users to create a new stock watch or edit an existing one. Used in Dashboard.tsx and WatchDetails.tsx

Input Validation is as follows: 

* Stock ticker is only visible and required when creating a new stock watch on Dashboard.tsx  
  * Stock ticker must be a non-empty string  
  * Stock ticker must correspond to a real stock (validated in backend via FinnHub API)   
* Purchased price must be a strictly positive (\>0) number with no more than 2 decimals. Exponential notation is also not allowed   
* Gain Percent Threshold must be a strictly positive (\>0) number. Exponential notation is also not allowed   
* Loss Percent Threshold must be a positive (\>=0) number. Exponential notation is also not allowed 

## Lib & Styling

### src/styles/global.css

Global CSS file. Mostly leftovers from previous iterations, but still used to set background color, and to style text input boxes used in LoginForm.tsx and WatchForm.tsx

### src/lib/ui.ts

Contains Tailwind CSS styling strings that are often re-used across different components. 

src/lib/useSSE.ts  
Custom hook to connect frontend to backend’s SSE stream for live alerts.
